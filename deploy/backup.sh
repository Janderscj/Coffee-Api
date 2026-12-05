#!/usr/bin/env bash
# Back up the production MongoDB: mongodump -> local file -> S3.
# Run on the server from the repo folder (~/coffee). The systemd timer in deploy/systemd/ runs it daily.
# Needs: BACKUP_BUCKET (S3 bucket name). The server's IAM role gives S3 access, so no AWS keys are stored.
set -euo pipefail

# systemd's default PATH has no /snap/bin, where the AWS CLI lives
export PATH="/snap/bin:$PATH"

: "${BACKUP_BUCKET:?Set BACKUP_BUCKET to the S3 bucket name}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
KEEP_DAYS="${KEEP_DAYS:-7}"
COMPOSE=(docker compose -f docker-compose.prod.yml)

cd "$(dirname "$0")/.."
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="$BACKUP_DIR/coffee-$stamp.archive.gz"

# If anything below fails, don't leave a half-written file that looks like a good backup
trap 'rm -f "$file"' ERR

echo "Dumping MongoDB to $file"
# The credentials are read inside the container from its own environment,
# so the password never appears on this host's command line.
"${COMPOSE[@]}" exec -T mongo sh -c \
  'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --quiet' \
  >"$file"

# Basic checks: the file is not empty and is a complete gzip stream
[ -s "$file" ] || { echo "Backup file is empty" >&2; false; }
gzip -t "$file"
echo "Dump OK: $(du -h "$file" | cut -f1)"

echo "Uploading to s3://$BACKUP_BUCKET/mongo/"
aws s3 cp --only-show-errors "$file" "s3://$BACKUP_BUCKET/mongo/$(basename "$file")"

trap - ERR

# Local copies are only for quick restores; S3 keeps 30 days (lifecycle rule)
find "$BACKUP_DIR" -name 'coffee-*.archive.gz' -mtime +"$KEEP_DAYS" -print -delete

echo "Backup finished: $(basename "$file")"
