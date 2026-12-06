/**
 * Middleware логирования запросов.
 * Формат: [2024-01-15 14:30:25] GET /users - 15ms
 */

const { formatDateTime } = require('../utils/format');

module.exports = async function logger(ctx, next) {
  const startedAt = Date.now();
  const timestamp = formatDateTime(new Date());

  try {
    await next();
  } finally {
    const duration = Date.now() - startedAt;
    console.log(`[${timestamp}] ${ctx.method} ${ctx.path} - ${duration}ms`);
  }
};
