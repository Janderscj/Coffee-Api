FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
COPY frontend/package.json ./frontend/
COPY package-lock.json ./
RUN npm ci --workspace=frontend
COPY frontend/. ./frontend/
RUN cd frontend && npm run build && if [ -d dist ]; then mv dist /out; else mv build /out; fi


FROM nginx:1.30-alpine
RUN apk upgrade --no-cache
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out /usr/share/nginx/html
EXPOSE 80