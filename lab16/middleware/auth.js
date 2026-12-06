/**
 * JWT-аутентификация и проверка ролей (задание 5).
 */

const jwt = require('jsonwebtoken');
const config = require('../config');
const users = require('../data/users');
const HttpError = require('../utils/http-error');

/**
 * Подписывает JWT для пользователя.
 * @param {Object} user
 * @returns {string}
 */
function sign(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

/**
 * Требует валидный JWT в заголовке Authorization: Bearer <token>.
 */
function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(
      new HttpError(401, 'Требуется заголовок Authorization: Bearer <token>')
    );
  }

  try {
    const payload = jwt.verify(token, config.jwt.secret);
    const user = users.findById(payload.sub);

    if (!user) {
      return next(new HttpError(401, 'Пользователь не найден'));
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(new HttpError(401, 'Недействительный или истёкший токен'));
  }
}

/**
 * Требует роль администратора.
 */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return next(new HttpError(401, 'Требуется авторизация'));
  }

  if (req.user.role !== 'admin') {
    return next(new HttpError(403, 'Доступ разрешён только администраторам'));
  }

  return next();
}

module.exports = { sign, requireAuth, requireAdmin };
