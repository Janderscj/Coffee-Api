FROM node:22-alpine

RUN apk upgrade --no-cache

WORKDIR /app

ENV NODE_ENV=production

COPY package.json ./
COPY backend/package.json ./backend/
COPY package-lock.json ./

RUN npm ci --omit=dev --workspace=backend

# The app starts with node directly, so npm is not needed at runtime.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

COPY backend/. ./backend/
WORKDIR /app/backend
USER node

EXPOSE 5000

CMD ["node", "src/index.js"]