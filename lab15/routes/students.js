/**
 * REST API студентов (задания 4-5): /students.
 * Поддерживает фильтрацию по группе, поиск, сортировку и пагинацию.
 */

const Router = require('@koa/router');
const students = require('../data/students');
const HttpError = require('../utils/http-error');
const { validateStudentPayload } = require('../utils/validate');

const router = new Router({ prefix: '/students' });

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

/**
 * Читает строковый query-параметр.
 * @param {Object} ctx
 * @param {string} name
 * @returns {string|undefined}
 */
function getStringQuery(ctx, name) {
  const value = ctx.query[name];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new HttpError(400, `Параметр "${name}" должен быть строкой`);
  }

  return value;
}

/**
 * Читает целочисленный query-параметр с проверкой диапазона.
 * @param {Object} ctx
 * @param {string} name
 * @param {{defaultValue: number, min: number, max: number}} options
 * @returns {number}
 */
function getIntegerQuery(ctx, name, { defaultValue, min, max }) {
  const raw = ctx.query[name];

  if (raw === undefined) {
    return defaultValue;
  }

  const value = Number(raw);

  if (
    typeof raw !== 'string' ||
    raw.trim() === '' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new HttpError(
      400,
      `Параметр "${name}" должен быть целым числом от ${min} до ${max}`
    );
  }

  return value;
}

// GET /students/groups — статистика по группам.
// Важно: маршрут объявлен до /:id, иначе "groups" попадёт в параметр ID.
router.get('/groups', (ctx) => {
  const groups = students.groupStats();

  ctx.body = {
    totalGroups: groups.length,
    groups,
  };
});

// GET /students — список с фильтрацией, поиском, сортировкой и пагинацией.
router.get('/', (ctx) => {
  const limit = getIntegerQuery(ctx, 'limit', {
    defaultValue: 10,
    min: 1,
    max: 100,
  });
  const offset = getIntegerQuery(ctx, 'offset', {
    defaultValue: 0,
    min: 0,
    max: 1_000_000,
  });
  const group = getStringQuery(ctx, 'group');
  const search = getStringQuery(ctx, 'search');
  const sort = getStringQuery(ctx, 'sort');

  if (!students.isValidSort(sort)) {
    throw new HttpError(
      400,
      'Параметр "sort" должен быть одним из: id, -id, name, -name, group, -group, course, -course'
    );
  }

  const result = students.query({ group, search, sort, limit, offset });

  ctx.body = {
    total: result.total,
    limit,
    offset,
    count: result.students.length,
    filters: {
      group: group ?? null,
      search: search ?? null,
      sort: sort ?? null,
    },
    students: result.students,
  };
});

// GET /students/:id — один студент.
router.get('/:id', (ctx) => {
  const id = parseId(ctx.params.id);
  const student = students.find(id);

  if (!student) {
    throw new HttpError(404, `Студент с ID ${id} не найден`);
  }

  ctx.body = student;
});

// POST /students — создание студента.
router.post('/', (ctx) => {
  const data = validateStudentPayload(ctx.request.body);
  const student = students.create(data);

  ctx.status = 201;
  ctx.body = student;
});

// PUT /students/:id — обновление студента.
router.put('/:id', (ctx) => {
  const id = parseId(ctx.params.id);
  const data = validateStudentPayload(ctx.request.body, { partial: true });

  if (Object.keys(data).length === 0) {
    throw new HttpError(400, 'Нет полей для обновления');
  }

  const student = students.update(id, data);

  if (!student) {
    throw new HttpError(404, `Студент с ID ${id} не найден`);
  }

  ctx.body = student;
});

// DELETE /students/:id — удаление студента.
router.delete('/:id', (ctx) => {
  const id = parseId(ctx.params.id);
  const student = students.remove(id);

  if (!student) {
    throw new HttpError(404, `Студент с ID ${id} не найден`);
  }

  ctx.body = {
    success: true,
    message: `Студент с ID ${id} удалён`,
    student,
  };
});

module.exports = router;
