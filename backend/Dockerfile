FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY package.json ./
COPY backend/package.json ./backend/
COPY package-lock.json ./

RUN npm ci --omit=dev --workspace=backend

COPY backend/. ./backend/
USER node

EXPOSE 5000

CMD ["npm", "start", "--workspace=backend"]