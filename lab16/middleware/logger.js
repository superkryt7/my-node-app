/**
 * Middleware логирования запросов (задание 3).
 * Формат: [2024-01-15 14:30:25] GET /api/books 200 - 15ms
 */

const { formatDateTime } = require('../utils/format');

module.exports = function logger(req, res, next) {
  const startedAt = Date.now();
  const timestamp = formatDateTime(new Date());

  res.on('finish', () => {
    const duration = Date.now() - startedAt;
    console.log(
      `[${timestamp}] ${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`
    );
  });

  next();
};
