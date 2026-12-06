/**
 * Middleware авторизации.
 * Проверяет наличие заголовка Authorization у защищённых маршрутов.
 */

module.exports = async function auth(ctx, next) {
  const authorization = ctx.get('Authorization');

  if (!authorization || authorization.trim() === '') {
    ctx.throw(401, 'Требуется заголовок Authorization');
  }

  // Сохраняем заголовок, чтобы его могли использовать следующие обработчики.
  ctx.state.authorization = authorization;

  await next();
};
