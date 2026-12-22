# Coffee Shop Menu: a MERN app with measured performance, monitoring, and CI/CD

A coffee shop menu site. Visitors browse the menu; one admin account adds, edits, and removes items. I built it as a backend and DevOps portfolio project: the app is small on purpose, and the work is in what surrounds it, including a database index and a Redis cache measured under load, Prometheus metrics with a Grafana dashboard, Docker images, and a GitHub Actions pipeline that tests, scans, smoke tests, and publishes them.

It started from the Traversy Media MERN "Goals" tutorial and was rebuilt from there.

**Status (December 2026):** live at [https://coffee.josh-anderson.dev](https://coffee.josh-anderson.dev), running on one AWS EC2 instance with Docker Compose, behind Caddy with a Let's Encrypt certificate. Images are published to GitHub Container Registry.

## Results

All numbers come from raw benchmark output on one laptop, with the API in production mode in Docker. Details, method, and limitations are in [PERFORMANCE.md](PERFORMANCE.md).

| Change                     | Throughput (req/s) | Median latency | What changed underneath                                         |
| -------------------------- | ------------------ | -------------- | --------------------------------------------------------------- |
| No index                   | 99                 | 190 ms         | MongoDB scans all 100,000 documents and sorts in memory         |
| Compound index             | 1,203 (about 12x)  | 15 ms          | MongoDB examines 21 documents, already in price order           |
| Index + Redis cache (warm) | 2,714 (about 2.3x) | 6 ms           | Most requests never reach MongoDB; measured hit ratio about 99% |

Things I found along the way:

- **Cache stampede, measured.** Each cold-cache run had about 420 misses instead of 21. That is 20 concurrent connections x 21 keys: every connection that asks for a key before it is cached goes to the database.
- **A disproven guess.** Production mode was 30% to 50% slower on the fast paths than my earlier development-mode runs. I suspected per-request JSON logging, turned it off as the only change, and it accounted for at most about 6%. The cause is still open, and the next test is written down in PERFORMANCE.md.
- **Where the database runs changed the picture.** Against a remote MongoDB Atlas free-tier cluster, the same code topped out near 110 req/s, and the cache gave about 50x instead of about 2x.

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|port 8080| N["nginx<br/>React build + /api proxy"]
  N -->|/api/| A["Express API<br/>Node 22"]
  A --> M[(MongoDB 7)]
  A --> R[("Redis 7<br/>cache")]
  P[Prometheus] -->|scrapes /metrics every 5 s| A
  G[Grafana] --> P
```

- **nginx** serves the React build and forwards `/api/` to the API. It does not forward `/metrics`, so metrics stay internal.
- **The API** checks Redis first. Cache keys include a version number; any admin edit increments it, which makes every older entry unreachable at once. Entries also expire after 60 seconds. If Redis is down, requests go straight to MongoDB and the response header `X-Cache: BYPASS` shows it.
- **`/health`** reports `ok`, `degraded` (Redis down, still serving), or `down` (MongoDB down, HTTP 503).
- **Prometheus and Grafana** are provisioned from files in `monitoring/`, so the dashboard comes up the same way on a fresh volume.

![Grafana dashboard: requests per second, server errors, cache lookups, latency p50 and p99, cache hit ratio](docs/images/grafana-dashboard.png)

## Tech stack

- **Backend:** Node 22, Express 5, Mongoose, Redis client, JWT auth with bcrypt, helmet, express-rate-limit, winston, prom-client
- **Frontend:** React 19, Redux Toolkit, React Router (Create React App), served by nginx
- **Data:** MongoDB 7, Redis 7
- **Monitoring:** Prometheus, Grafana
- **Delivery:** Docker, Docker Compose, GitHub Actions, Trivy, GitHub Container Registry

## CI/CD

Every push and pull request runs `.github/workflows/ci.yml`:

1. **Checks:** lint, format check, backend tests (against a real MongoDB service container), and a production frontend build.
2. **Build, scan, smoke test:** builds both images, scans them with Trivy (the job fails on fixable HIGH or CRITICAL vulnerabilities), then starts the stack with Docker Compose using those same images and checks `/health` and a menu request through nginx.
3. **Publish (pushes to `main` only):** pushes both images to GitHub Container Registry, tagged with the commit SHA and `latest`.

`main` is protected: changes arrive through pull requests, squash-merged, and only when the first two jobs pass. CI uses no repository secrets; the smoke test generates throwaway credentials.

## Deployment

The live site runs on one AWS EC2 instance with `docker-compose.prod.yml`, which pulls the published images from GitHub Container Registry.

- **HTTPS:** Caddy exposed on ports 80 and 443 obtains and renews a Let's Encrypt certificate on its own. Requests go Caddy -> nginx -> Express API.
- **Firewall:** `ufw` and the AWS security group allow only SSH, 80, and 443. MongoDB, Redis, Prometheus, and Grafana are not reachable from the internet.
- **Private monitoring:** Grafana and Prometheus are bound to `127.0.0.1` on the server and reached through an SSH tunnel.
- **Secrets:** production values live only in a `.env` file on the server, generated separately from local ones. Nothing secret is in git or in the images.
- **Real client IPs behind two proxies:** Express trusts two proxy hops (`TRUST_PROXY_HOPS=2`), so the rate limiter sees each visitor's IP instead of Caddy's. This avoids shared rate-limit counter.
- **Backups:** a systemd timer runs `deploy/backup.sh` daily. It runs `mongodump` inside the MongoDB container, checks the archive, and uploads it to a private, encrypted S3 bucket that deletes objects after 30 days.
- **Tested:** backup downloaded from S3 restored into a separate MongoDB container (all documents and indexes present), and after a server reboot all seven containers and the backup timer came back on their own.

To deploy an update on the server: `git pull`, `docker compose pull`, `docker compose up -d`.

## Running it locally

Requirements: Docker Desktop (or Docker Engine with Compose) and Node 22 for the tests.

1. Copy `.env.example` to `.env` in the repo root and fill in your own values (never commit `.env`). Every variable is explained in the example file. The main ones:

   | Variable                 | Purpose                                                         |
   | ------------------------ | --------------------------------------------------------------- |
   | `PORT`                   | API port, `5000`                                                |
   | `MONGO_ROOT_USERNAME`    | MongoDB root user (the compose file builds `MONGO_URI` from it) |
   | `MONGO_ROOT_PASSWORD`    | MongoDB root password                                           |
   | `JWT_SECRET`             | Secret for signing login tokens                                 |
   | `CORS_ORIGINS`           | Browser origins allowed to call the API; login fails without it |
   | `GRAFANA_ADMIN_PASSWORD` | Grafana admin password                                          |
   | `LOG_LEVEL`              | Optional; default `info`                                        |
   | `CACHE_ENABLED`          | Optional; `false` turns the Redis cache off                     |
   | `ALLOW_REGISTRATION`     | Optional; registration is closed unless this is `true`          |

2. Start everything:

   ```bash
   docker compose up -d --build
   ```

   - Menu: http://localhost:8080
   - Grafana: http://localhost:3001 (user `admin`)
   - Prometheus: http://localhost:9090
   - API health: http://localhost:5000/health

   All ports are bound to `127.0.0.1`, so they are reachable only from your own machine.

3. Load the starting menu. The script inserts it only when the menu is empty; if items already exist, it skips and changes nothing:

   ```bash
   docker compose exec -T coffee-api node src/scripts/seedDatabase.js
   ```

   To replace an existing menu with the starting one, add `-e SEED_RESET=true` after `-T`. This deletes all current menu items first.

4. Create the first admin. The password is typed without being shown and never appears in the command:

   ```bash
   read -rp "Admin email: " ADMIN_EMAIL
   read -rsp "Admin password (12+ characters): " ADMIN_PASSWORD; echo
   export ADMIN_EMAIL ADMIN_PASSWORD ADMIN_NAME=Owner
   docker compose exec -T -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD coffee-api node src/scripts/createAdmin.js
   unset ADMIN_EMAIL ADMIN_PASSWORD ADMIN_NAME
   ```

   Then log in at http://localhost:8080/login and manage the menu at `/admin`.

### Tests

The tests use their own MongoDB container on port 27019, so they never touch the Compose database:

```bash
docker run -d --name coffee-test-mongo -p 127.0.0.1:27019:27017 mongo:7   # first time only
npm ci
npm test
```

They cover authentication and roles (401 without a token, 403 for a normal user), the admin create, update, and delete routes, menu filtering and paging, registration rules, the health check, and the admin-creation logic.

## What I would improve next

- **Cache stampede:** add lock or request coalescing, then re-measure the misses per cold run.
- **Request validation:** use a schema library for request bodies instead of hand-written checks.
- **Automated deploys:** a CI job that deploys over SSH after the images are published.
- **Deploys that skip a container:** `docker compose up -d` sometimes ignores update on restart, leaving container on the previous image. The workaround is `--force-recreate`;
