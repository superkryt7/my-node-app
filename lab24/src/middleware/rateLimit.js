'use strict';

const { logger } = require('../utils/logger');

const DEFAULT_SKIP_PATHS = ['/health', '/ready', '/metrics', '/api-docs', '/api-docs.json'];

function createRateLimit(options = {}) {
  const windowMs = options.windowMs || 60000;
  const max = options.max || 100;
  const targetLogger = options.logger || logger;
  const skipPaths = options.skipPaths || DEFAULT_SKIP_PATHS;
  const buckets = new Map();

  function shouldSkip(path) {
    return skipPaths.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  }

  function cleanup(now) {
    if (buckets.size < 500) return;
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  return async function rateLimitMiddleware(ctx, next) {
    if (shouldSkip(ctx.path)) {
      await next();
      return;
    }
    const now = Date.now();
    cleanup(now);
    const key = ctx.ip || 'unknown';
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    ctx.set('RateLimit-Limit', String(max));
    ctx.set('RateLimit-Remaining', String(remaining));
    ctx.set('RateLimit-Reset', String(resetSeconds));
    if (bucket.count > max) {
      ctx.set('Retry-After', String(resetSeconds));
      ctx.status = 429;
      ctx.body = { error: 'Too many requests', status: 429 };
      targetLogger.warn(`[RATE-LIMIT] Превышен лимит запросов: ip=${key}, max=${max}/${windowMs}ms`);
      return;
    }
    await next();
  };
}

module.exports = {
  createRateLimit,
};
