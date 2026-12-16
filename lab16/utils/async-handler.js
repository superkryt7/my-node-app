/**
 * Обёртка для асинхронных обработчиков Express.
 * Передаёт отклонённый промис в централизованный обработчик ошибок.
 * @param {Function} handler
 * @returns {Function}
 */
module.exports = function asyncHandler(handler) {
  return function wrapped(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
};
