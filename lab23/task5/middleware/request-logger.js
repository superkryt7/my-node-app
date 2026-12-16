'use strict';

function createRequestLogger(options = {}) {
  const { log = console.log, metrics = null } = options;
  return async function requestLogger(ctx, next) {
    const started = process.hrtime.bigint();
    try {
      await next();
    } finally {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      if (metrics) metrics.recordRequest(durationMs, ctx.status);
      log(`[HTTP] ${ctx.method} ${ctx.url} → ${ctx.status} (${durationMs.toFixed(1)}ms)`);
    }
  };
}

module.exports = { createRequestLogger };
