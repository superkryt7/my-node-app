'use strict';

const { logger } = require('../utils/logger');

function createRequestLogger(targetLogger = logger) {
  return async function requestLogger(ctx, next) {
    const startedAt = process.hrtime.bigint();
    try {
      await next();
    } finally {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      targetLogger.info(`[HTTP] ${ctx.method} ${ctx.originalUrl} -> ${ctx.status} (${durationMs.toFixed(1)} ms)`, {
        ip: ctx.ip,
        status: ctx.status,
        method: ctx.method,
        path: ctx.path,
        durationMs: Number(durationMs.toFixed(2)),
      });
    }
  };
}

module.exports = {
  createRequestLogger,
  loggerMiddleware: createRequestLogger(),
};
