# syntax=docker/dockerfile:1
# ЛР24, группа 478: REST API пользователей (Koa.js + MongoDB)
# Контекст сборки — корень репозитория:
#   docker build -f lab24/docker/Dockerfile -t my-node-app-lab24 .

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    WS_PORT=3001 \
    LAB24_UPLOADS_DIR=/app/lab24/uploads
WORKDIR /app

RUN addgroup -S app && adduser -S app -G app \
    && mkdir -p /app/lab24/uploads /app/lab24/logs \
    && chown -R app:app /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY lab24/src ./lab24/src
COPY lab24/scripts ./lab24/scripts
COPY lab24/migrations ./lab24/migrations
COPY lab24/task1 ./lab24/task1
COPY lab24/docs ./lab24/docs

USER app
EXPOSE 3000 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "lab24/src/server.js"]
