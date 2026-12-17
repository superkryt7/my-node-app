'use strict';

const authService = require('../services/authService');
const {
  registerSchema,
  loginSchema,
  refreshSchema,
  ensureValid,
} = require('../utils/validation');

function getBody(ctx, schema) {
  const raw = ctx.state && ctx.state.validatedBody !== undefined
    ? ctx.state.validatedBody
    : ((ctx.request && ctx.request.body) || {});
  return ensureValid(schema, raw, 'body');
}

/**
 * @openapi
 * /api/auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Регистрация пользователя
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password]
 *             properties:
 *               name: { type: string, example: 'Иван Иванов' }
 *               email: { type: string, format: email, example: 'ivan@example.com' }
 *               password: { type: string, minLength: 6, example: 'secret123' }
 *               group_name: { type: string, example: '478' }
 *               age: { type: integer, example: 20 }
 *               course: { type: integer, example: 2 }
 *     responses:
 *       201:
 *         description: Пользователь зарегистрирован, выданы токены
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/AuthTokens'
 *                 - type: object
 *                   properties:
 *                     data: { $ref: '#/components/schemas/User' }
 *       400:
 *         description: Ошибка валидации
 *       409:
 *         description: Email уже существует
 */
async function register(ctx) {
  const body = getBody(ctx, registerSchema);
  const result = await authService.register(body, {
    ip: ctx.ip,
    userAgent: ctx.get('user-agent'),
  });
  ctx.status = 201;
  ctx.body = {
    data: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresIn: result.expiresIn,
  };
}

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Вход по email и паролю, выдача JWT
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email, example: 'admin@student.example' }
 *               password: { type: string, example: 'Admin478!' }
 *     responses:
 *       200:
 *         description: Токены доступа
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/AuthTokens'
 *                 - type: object
 *                   properties:
 *                     data: { $ref: '#/components/schemas/User' }
 *       401:
 *         description: Invalid credentials
 */
async function login(ctx) {
  const body = getBody(ctx, loginSchema);
  const result = await authService.login({
    ...body,
    ip: ctx.ip,
    userAgent: ctx.get('user-agent'),
  });
  ctx.body = {
    data: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresIn: result.expiresIn,
  };
}

/**
 * @openapi
 * /api/auth/refresh:
 *   post:
 *     tags: [Auth]
 *     summary: Обновление access-токена по refresh-токену
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken: { type: string }
 *     responses:
 *       200:
 *         description: Новая пара токенов
 *       401:
 *         description: Неверный или истёкший refresh-токен
 */
async function refresh(ctx) {
  const body = getBody(ctx, refreshSchema);
  const result = await authService.refresh(body.refreshToken);
  ctx.body = {
    data: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresIn: result.expiresIn,
  };
}

/**
 * @openapi
 * /api/auth/logout:
 *   post:
 *     tags: [Auth]
 *     summary: Выход и отзыв refresh-токена
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken: { type: string }
 *     responses:
 *       200:
 *         description: Refresh-токен отозван
 */
async function logout(ctx) {
  const body = getBody(ctx, refreshSchema);
  const result = await authService.logout(body.refreshToken);
  ctx.body = { data: result };
}

module.exports = {
  register,
  login,
  refresh,
  logout,
};
