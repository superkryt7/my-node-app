'use strict';

const userService = require('../services/userService');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  searchQuerySchema,
  exportQuerySchema,
  importUsersSchema,
  ensureValid,
} = require('../utils/validation');

function getValidated(ctx, schema, source) {
  if (source === 'query') {
    const raw = ctx.state && ctx.state.validatedQuery !== undefined ? ctx.state.validatedQuery : (ctx.query || {});
    return ensureValid(schema, raw, 'query');
  }
  const raw = ctx.state && ctx.state.validatedBody !== undefined
    ? ctx.state.validatedBody
    : ((ctx.request && ctx.request.body) || {});
  return ensureValid(schema, raw, 'body');
}

/**
 * @openapi
 * /api/users:
 *   get:
 *     tags: [Users]
 *     summary: Список пользователей с пагинацией, фильтрами, поиском и сортировкой
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 10 }
 *       - in: query
 *         name: group_name
 *         schema: { type: string, enum: ['478', '479', '480', '481', '482'] }
 *       - in: query
 *         name: course
 *         schema: { type: integer, minimum: 1, maximum: 4 }
 *       - in: query
 *         name: age_min
 *         schema: { type: integer, minimum: 16, maximum: 100 }
 *       - in: query
 *         name: age_max
 *         schema: { type: integer, minimum: 16, maximum: 100 }
 *       - in: query
 *         name: search
 *         schema: { type: string, minLength: 2, example: 'Иван' }
 *       - in: query
 *         name: sort
 *         schema: { type: string, example: '-created_at' }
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
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *   post:
 *     tags: [Users]
 *     summary: Создание пользователя (требуется JWT)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, group_name]
 *             properties:
 *               name: { type: string, example: 'Пётр Смирнов' }
 *               email: { type: string, format: email, example: 'petr.smirnov@student.example' }
 *               group_name: { type: string, example: '478' }
 *               age: { type: integer, example: 20 }
 *               course: { type: integer, example: 2 }
 *               password: { type: string, minLength: 6 }
 *               role: { type: string, enum: [user, admin, moderator] }
 *     responses:
 *       201:
 *         description: Пользователь создан
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data: { $ref: '#/components/schemas/User' }
 *       400:
 *         description: Ошибка валидации
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       401:
 *         description: Требуется токен
 *       403:
 *         description: Недостаточно прав
 *       409:
 *         description: Email уже существует
 */
async function list(ctx) {
  const query = getValidated(ctx, listUsersQuerySchema, 'query');
  ctx.body = await userService.listUsers(query);
}

/**
 * @openapi
 * /api/users/search:
 *   get:
 *     tags: [Users]
 *     summary: Текстовый поиск по имени и email с ранжированием
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema: { type: string, minLength: 2, example: 'Иван' }
 *     responses:
 *       200:
 *         description: Результаты поиска
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 found: { type: integer }
 *                 data:
 *                   type: array
 *                   items:
 *                     allOf:
 *                       - $ref: '#/components/schemas/User'
 *                       - type: object
 *                         properties:
 *                           score: { type: number, example: 1.5 }
 *       400:
 *         description: Ошибка валидации
 */
async function search(ctx) {
  const query = getValidated(ctx, searchQuerySchema, 'query');
  ctx.body = await userService.searchUsers(query.q);
}

/**
 * @openapi
 * /api/users/stats:
 *   get:
 *     tags: [Users]
 *     summary: Статистика пользователей (агрегация MongoDB)
 *     responses:
 *       200:
 *         description: Общее количество, средний возраст, распределение по группам и курсам
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 total: { type: integer, example: 100 }
 *                 averageAge: { type: number, example: 20.5 }
 *                 byGroup:
 *                   type: object
 *                   additionalProperties: { type: integer }
 *                 byCourse:
 *                   type: object
 *                   additionalProperties: { type: integer }
 */
async function stats(ctx) {
  ctx.body = await userService.getStats();
}

/**
 * @openapi
 * /api/users/export:
 *   get:
 *     tags: [Users]
 *     summary: Экспорт пользователей в CSV или JSON
 *     parameters:
 *       - in: query
 *         name: format
 *         schema: { type: string, enum: [csv, json], default: csv }
 *     responses:
 *       200:
 *         description: CSV-файл или JSON-массив пользователей
 *         content:
 *           text/csv:
 *             schema: { type: string }
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 count: { type: integer }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/User' }
 *       400:
 *         description: Ошибка валидации query-параметров
 */
async function exportCsv(ctx) {
  const query = getValidated(ctx, exportQuerySchema, 'query');
  const result = await userService.exportUsers(query.format);
  ctx.set('X-Total-Count', String(result.count));
  if (result.format === 'json') {
    ctx.set('Content-Disposition', 'attachment; filename="users.json"');
    ctx.body = { count: result.count, data: result.data };
    return;
  }
  ctx.set('Content-Type', 'text/csv; charset=utf-8');
  ctx.set('Content-Disposition', 'attachment; filename="users.csv"');
  ctx.body = result.csv;
}

/**
 * @openapi
 * /api/users/import:
 *   post:
 *     tags: [Users]
 *     summary: Импорт пользователей из JSON-массива (только роль admin)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [users]
 *             properties:
 *               users:
 *                 type: array
 *                 maxItems: 500
 *                 items:
 *                   type: object
 *                   required: [name, email, group_name]
 *                   properties:
 *                     name: { type: string, example: 'Импорт Пользователь' }
 *                     email: { type: string, format: email, example: 'import.user@student.example' }
 *                     group_name: { type: string, example: '478' }
 *                     age: { type: integer, example: 20 }
 *                     course: { type: integer, example: 2 }
 *                     password: { type: string, minLength: 6 }
 *                     role: { type: string, enum: [user, admin, moderator] }
 *     responses:
 *       201:
 *         description: Результат импорта (импортировано, пропущено дубликатов)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     total: { type: integer }
 *                     imported: { type: integer }
 *                     skipped: { type: integer }
 *                     errors:
 *                       type: array
 *                       items: { type: object }
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Требуется токен
 *       403:
 *         description: Forbidden — admin role required
 */
async function importUsers(ctx) {
  const body = getValidated(ctx, importUsersSchema, 'body');
  const actor = (ctx.state && ctx.state.user) || ctx.user || null;
  const summary = await userService.importUsers(body.users, actor);
  ctx.status = 201;
  ctx.body = { data: summary };
}

/**
 * @openapi
 * /api/users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Пользователь по идентификатору
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Пользователь
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data: { $ref: '#/components/schemas/User' }
 *       404:
 *         description: Пользователь не найден
 *   put:
 *     tags: [Users]
 *     summary: Обновление пользователя (admin или владелец)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               email: { type: string, format: email }
 *               group_name: { type: string }
 *               age: { type: integer }
 *               course: { type: integer }
 *               password: { type: string, minLength: 6 }
 *               role: { type: string, enum: [user, admin, moderator] }
 *     responses:
 *       200:
 *         description: Пользователь обновлён
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Требуется токен
 *       403:
 *         description: Недостаточно прав
 *       404:
 *         description: Пользователь не найден
 *       409:
 *         description: Email уже существует
 *   delete:
 *     tags: [Users]
 *     summary: Удаление пользователя (soft delete, admin или владелец)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Пользователь помечен как удалённый
 *       401:
 *         description: Требуется токен
 *       403:
 *         description: Недостаточно прав
 *       404:
 *         description: Пользователь не найден
 */
async function getById(ctx) {
  const user = await userService.getUserById(ctx.params.id);
  ctx.body = { data: user };
}

async function create(ctx) {
  const body = getValidated(ctx, createUserSchema, 'body');
  const actor = (ctx.state && ctx.state.user) || ctx.user || null;
  const user = await userService.createUser(body, actor);
  ctx.status = 201;
  ctx.body = { data: user };
}

async function update(ctx) {
  const body = getValidated(ctx, updateUserSchema, 'body');
  const actor = (ctx.state && ctx.state.user) || ctx.user || null;
  const user = await userService.updateUser(ctx.params.id, body, actor);
  ctx.body = { data: user };
}

async function remove(ctx) {
  const actor = (ctx.state && ctx.state.user) || ctx.user || null;
  const result = await userService.deleteUser(ctx.params.id, actor);
  ctx.body = { data: result };
}

/**
 * @openapi
 * /api/users/{id}/avatar:
 *   post:
 *     tags: [Users]
 *     summary: Загрузка аватара пользователя (multipart/form-data, JPEG/PNG/WebP до 2 МБ)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [avatar]
 *             properties:
 *               avatar: { type: string, format: binary }
 *     responses:
 *       200:
 *         description: Аватар загружен
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data: { $ref: '#/components/schemas/User' }
 *       400:
 *         description: Файл не передан или неверный формат
 *       401:
 *         description: Требуется токен
 *       403:
 *         description: Недостаточно прав
 *       404:
 *         description: Пользователь не найден
 */
async function uploadAvatar(ctx) {
  const actor = (ctx.state && ctx.state.user) || ctx.user || null;
  const user = await userService.setAvatar(ctx.params.id, ctx.file, actor);
  ctx.body = { data: user };
}

module.exports = {
  list,
  search,
  stats,
  exportCsv,
  importUsers,
  getById,
  create,
  update,
  remove,
  uploadAvatar,
};
