'use strict';

const helmet = require('helmet');

const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
    },
  },
});

function koaHelmet() {
  return async function helmetKoa(ctx, next) {
    await new Promise((resolve, reject) => {
      helmetMiddleware(ctx.req, ctx.res, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    await next();
  };
}

function createCorsMiddleware(origins = []) {
  const allowed = new Set(origins);
  return async function corsMiddleware(ctx, next) {
    const origin = ctx.get('Origin');
    if (origin && allowed.has(origin)) {
      ctx.set('Access-Control-Allow-Origin', origin);
      ctx.set('Vary', 'Origin');
      ctx.set('Access-Control-Allow-Credentials', 'true');
      ctx.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      ctx.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      ctx.set('Access-Control-Expose-Headers', 'X-Group, RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset');
    }
    if (ctx.method === 'OPTIONS') {
      if (origin && !allowed.has(origin)) {
        ctx.status = 403;
        ctx.body = { error: 'CORS origin not allowed', status: 403 };
        return;
      }
      ctx.status = 204;
      return;
    }
    await next();
  };
}

module.exports = {
  koaHelmet,
  createCorsMiddleware,
};
