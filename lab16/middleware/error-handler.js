/**
 * Централизованная обработка ошибок (задание 3).
 * Возвращает JSON вида { "error": "...", "status": 404 }.
 */

module.exports = function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  let status = Number(error.status || error.statusCode) || 500;
  let message = error.message || 'Ошибка сервера';
  let details;

  if (error.name === 'ValidationError' || error.isJoi) {
    status = 400;
    message = 'Ошибка валидации данных';
    details = Array.isArray(error.details)
      ? error.details.map((item) => item.message)
      : undefined;
  }

  if (error.details !== undefined && details === undefined) {
    details = error.details;
  }

  if (status >= 500) {
    console.error('Необработанная ошибка:', error);
    message = 'Внутренняя ошибка сервера';
    details = undefined;
  }

  const body = { error: message, status };

  if (details !== undefined) {
    body.details = details;
  }

  res.status(status).json(body);
};
