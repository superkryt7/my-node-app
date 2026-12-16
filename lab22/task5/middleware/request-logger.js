'use strict';

const { formatTimestamp } = require('../../lib/common');

function createRequestLogger(log = console.log) {
  return async function requestLogger(ctx, next) {
    const started = process.hrtime.bigint();
    await next();
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    log(`[${formatTimestamp()}] [INFO] ${ctx.method} ${ctx.url} -> ${ctx.status} (${durationMs.toFixed(1)}ms)`);
  };
}

module.exports = { createRequestLogger };
