'use strict';

const CACHEABLE_PREFIXES = ['/api/students', '/api/groups'];

function isCacheable(ctx) {
  if (ctx.method !== 'GET') return false;
  return CACHEABLE_PREFIXES.some(
    (prefix) => ctx.path === prefix || ctx.path.startsWith(`${prefix}/`)
  );
}

function createCacheMiddleware(cache) {
  return async function cacheMiddleware(ctx, next) {
    if (!isCacheable(ctx)) {
      await next();
      return;
    }
    const key = `${ctx.path}${ctx.search}`;
    const cached = cache.get(key);
    if (cached !== undefined) {
      ctx.status = 200;
      ctx.body = JSON.parse(JSON.stringify(cached));
      ctx.set('X-Cache', 'HIT');
      return;
    }
    await next();
    if (ctx.status === 200 && ctx.body !== undefined && ctx.body !== null) {
      ctx.set('X-Cache', 'MISS');
      cache.set(key, JSON.parse(JSON.stringify(ctx.body)));
    }
  };
}

module.exports = { CACHEABLE_PREFIXES, isCacheable, createCacheMiddleware };
