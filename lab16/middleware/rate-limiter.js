/**
 * Middleware ограничения скорости запросов (задание 3).
 * Не более 100 запросов в минуту с одного IP.
 * Информация о лимите возвращается в заголовках ответа.
 */

const config = require('../config');

const buckets = new Map();

module.exports = function rateLimiter(req, res, next) {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';

  let bucket = buckets.get(key);

  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + config.rateLimit.windowMs };
    buckets.set(key, bucket);
  }

  bucket.count += 1;

  const remaining = Math.max(0, config.rateLimit.max - bucket.count);
  const resetSeconds = Math.ceil(bucket.resetAt / 1000);

  res.set('X-RateLimit-Limit', String(config.rateLimit.max));
  res.set('X-RateLimit-Remaining', String(remaining));
  res.set('X-RateLimit-Reset', String(resetSeconds));

  if (bucket.count > config.rateLimit.max) {
    res.set(
      'Retry-After',
      String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)))
    );

    res.status(429).json({
      error: 'Слишком много запросов. Попробуйте позже',
      status: 429,
    });

    return;
  }

  next();
};

/**
 * Сбрасывает счётчики (используется в тестах).
 */
module.exports.reset = function reset() {
  buckets.clear();
};
