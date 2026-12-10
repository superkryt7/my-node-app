/**
 * Регистрация и вход по JWT (задание 5).
 */

const express = require('express');
const users = require('../data/users');
const { sign, requireAuth } = require('../middleware/auth');
const HttpError = require('../utils/http-error');
const { validate, registerSchema, loginSchema } = require('../utils/validate');
const { logOperation } = require('../utils/operation-log');

const router = express.Router();

// POST /auth/register — регистрация читателя.
router.post('/register', (req, res) => {
  const data = validate(registerSchema, req.body);
  const user = users.register(data);

  logOperation('REGISTER_USER', { id: user.id, email: user.email }, user.email);

  res.status(201).json({
    message: 'Пользователь успешно зарегистрирован',
    user,
  });
});

// POST /auth/login — вход и выдача JWT.
router.post('/login', (req, res) => {
  const data = validate(loginSchema, req.body);
  const user = users.authenticate(data.email, data.password);

  if (!user) {
    throw new HttpError(401, 'Неверный email или пароль');
  }

  const token = sign(user);

  logOperation('LOGIN', { email: user.email }, user.email);

  res.json({
    message: 'Вход выполнен успешно',
    token,
    tokenType: 'Bearer',
    expiresIn: '1h',
    user,
  });
});

// GET /auth/me — данные текущего пользователя.
router.get('/me', requireAuth, (req, res) => {
  res.json(req.user);
});

module.exports = router;
