'use strict';

const userService = require('../services/userService');
const authService = require('../services/authService');
const {
  listUsersQuerySchema,
  loginAttemptsQuerySchema,
  ensureValid,
} = require('../utils/validation');

/**
 * @openapi
 * /api/admin/users:
 *   get:
 *     tags: [Admin]
 *     summary: Полный список пользователей с пагинацией (только роль admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 100 }
 *       - in: query
 *         name: group_name
 *         schema: { type: string, enum: ['478', '479', '480', '481', '482'] }
 *       - in: query
 *         name: sort
 *         schema: { type: string, example: 'name' }
 *     responses:
 *       200:
 *         description: Список пользователей
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/User' }
 *                 pagination: { $ref: '#/components/schemas/Pagination' }
 *       400:
 *         description: Ошибка валидации query-параметров
 *       401:
 *         description: Требуется токен
 *       403:
 *         description: Forbidden — admin role required
 */
async function listUsers(ctx) {
  const rawQuery = ctx.state && ctx.state.validatedQuery !== undefined ? ctx.state.validatedQuery : (ctx.query || {});
  const query = ensureValid(listUsersQuerySchema, rawQuery, 'query');
  ctx.body = await userService.listAllForAdmin(query);
}

/**
 * @openapi
 * /api/admin/login-attempts:
 *   get:
 *     tags: [Admin]
 *     summary: Журнал попыток входа (только роль admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
 *     responses:
 *       200:
 *         description: Последние попытки входа
 *       403:
 *         description: Forbidden — admin role required
 */
async function listLoginAttempts(ctx) {
  const rawQuery = ctx.state && ctx.state.validatedQuery !== undefined ? ctx.state.validatedQuery : (ctx.query || {});
  const query = ensureValid(loginAttemptsQuerySchema, rawQuery, 'query');
  const attempts = await authService.getLoginAttempts(query.limit);
  ctx.body = { data: attempts, total: attempts.length };
}

module.exports = {
  listUsers,
  listLoginAttempts,
};
