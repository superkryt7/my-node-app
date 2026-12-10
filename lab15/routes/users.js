/**
 * REST API пользователей (задание 2): /api/users.
 */

const Router = require('@koa/router');
const users = require('../data/users');
const HttpError = require('../utils/http-error');
const { validateUserPayload } = require('../utils/validate');

const router = new Router({ prefix: '/api/users' });

/**
 * Разбирает ID из параметра маршрута.
 * @param {string} raw
 * @returns {number}
 */
function parseId(raw) {
  const id = Number(raw);

  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'ID должен быть положительным целым числом');
  }

  return id;
}

// GET /api/users — список всех пользователей.
router.get('/', (ctx) => {
  ctx.body = users.list();
});

// GET /api/users/:id — один пользователь.
router.get('/:id', (ctx) => {
  const id = parseId(ctx.params.id);
  const user = users.find(id);

  if (!user) {
    throw new HttpError(404, `Пользователь с ID ${id} не найден`);
  }

  ctx.body = user;
});

// POST /api/users — создание пользователя.
router.post('/', (ctx) => {
  const data = validateUserPayload(ctx.request.body);
  const user = users.create(data);

  ctx.status = 201;
  ctx.body = user;
});

// PUT /api/users/:id — обновление пользователя.
router.put('/:id', (ctx) => {
  const id = parseId(ctx.params.id);
  const data = validateUserPayload(ctx.request.body, { partial: true });

  if (Object.keys(data).length === 0) {
    throw new HttpError(400, 'Нет полей для обновления');
  }

  const user = users.update(id, data);

  if (!user) {
    throw new HttpError(404, `Пользователь с ID ${id} не найден`);
  }

  ctx.body = user;
});

// DELETE /api/users/:id — удаление пользователя.
router.delete('/:id', (ctx) => {
  const id = parseId(ctx.params.id);
  const user = users.remove(id);

  if (!user) {
    throw new HttpError(404, `Пользователь с ID ${id} не найден`);
  }

  ctx.body = {
    success: true,
    message: `Пользователь с ID ${id} удалён`,
    user,
  };
});

module.exports = router;
