/**
 * Middleware обработки ошибок.
 * Перехватывает любые исключения и возвращает JSON-ответ,
 * статус которого соответствует типу ошибки.
 */

module.exports = async function errorHandler(ctx, next) {
  try {
    await next();
  } catch (error) {
    const status = error.status || error.statusCode || 500;

    ctx.status = status;

    const body = {
      error:
        status < 500
          ? error.message
          : 'Внутренняя ошибка сервера',
      status,
    };

    if (error.details !== undefined) {
      body.details = error.details;
    }

    ctx.body = body;

    if (status >= 500) {
      console.error('Необработанная ошибка:', error);
    }
  }
};
