/**
 * In-memory кэширование GET-ответов (задание 5).
 * Время жизни кэша — 5 минут.
 */

const config = require('../config');

/**
 * Создаёт middleware кэширования.
 * @param {{ttlMs?: number}} [options]
 * @returns {Function}
 */
function createCache({ ttlMs = config.cache.ttlMs } = {}) {
  const store = new Map();

  function middleware(req, res, next) {
    if (req.method !== 'GET') {
      return next();
    }

    const key = req.originalUrl;
    const cached = store.get(key);

    if (cached && cached.expiresAt > Date.now()) {
      res.set('X-Cache', 'HIT');
      res.status(cached.status).json(cached.body);
      return;
    }

    if (cached) {
      store.delete(key);
    }

    const originalJson = res.json.bind(res);

    res.json = (body) => {
      if (res.statusCode === 200) {
        store.set(key, {
          status: res.statusCode,
          body,
          expiresAt: Date.now() + ttlMs,
        });
      }

      res.set('X-Cache', 'MISS');
      return originalJson(body);
    };

    next();
  }

  middleware.clear = () => {
    store.clear();
  };

  middleware.stats = () => ({ size: store.size });

  return middleware;
}

module.exports = createCache;
