'use strict';

const { Registry, collectDefaultMetrics, Counter, Histogram } = require('prom-client');

function normalizePath(path) {
  if (!path) return '/';
  if (/^\/api\/users\/[0-9a-fA-F]{24}$/.test(path)) return '/api/users/:id';
  if (path.startsWith('/api-docs/')) return '/api-docs/*';
  return path;
}

function createMetrics() {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });

  const httpRequestsTotal = new Counter({
    name: 'http_requests_total',
    help: 'Общее количество HTTP-запросов',
    labelNames: ['method', 'path', 'status'],
    registers: [registry],
  });

  const httpRequestDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Длительность HTTP-запросов в секундах',
    labelNames: ['method', 'path', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  });

  function middleware() {
    return async function metricsMiddleware(ctx, next) {
      const startedAt = process.hrtime.bigint();
      try {
        await next();
      } finally {
        const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
        const path = normalizePath(ctx.path);
        const labels = {
          method: ctx.method,
          path,
          status: String(ctx.status),
        };
        httpRequestsTotal.inc(labels);
        httpRequestDuration.observe(labels, durationSeconds);
      }
    };
  }

  return { registry, httpRequestsTotal, httpRequestDuration, middleware };
}

module.exports = {
  createMetrics,
  normalizePath,
};
