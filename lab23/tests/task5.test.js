'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const {
  validateCreateStudent,
  validateUpdateStudent,
  validateListOptions,
  validateSearchQuery,
  validateGroupName,
  validateObjectId,
} = require('../lib/validation');
const { ValidationError } = require('../lib/errors');
const { CacheService } = require('../task5/services/cache-service');
const { MetricsService } = require('../task5/services/metrics-service');
const { buildSeedStudents } = require('../lib/seed-students');
const { request, startTestApp, waitFor } = require('./helpers');

let app;

before(async () => {
  app = await startTestApp({ collectionName: 'students_test' });
});

after(async () => {
  if (app) await app.close();
});

test('validateCreateStudent нормализует поля', () => {
  const student = validateCreateStudent({
    name: '  Иван Иванов  ',
    group_name: ' 478 ',
    course: 2,
    grade: 4.5,
    email: 'IVAN@Student.Example',
  });
  assert.equal(student.name, 'Иван Иванов');
  assert.equal(student.group_name, '478');
  assert.equal(student.course, 2);
  assert.equal(student.grade, 4.5);
  assert.equal(student.email, 'ivan@student.example');
  assert.ok(student.created_at instanceof Date);
});

test('validateCreateStudent отклоняет неверные данные', () => {
  assert.throws(() => validateCreateStudent({ name: 'И', group_name: '478', course: 2 }), ValidationError);
  assert.throws(() => validateCreateStudent({ name: 'Иван', group_name: '47', course: 2 }), ValidationError);
  assert.throws(() => validateCreateStudent({ name: 'Иван', group_name: '478', course: 5 }), ValidationError);
  assert.throws(() => validateCreateStudent({ name: 'Иван', group_name: '478', course: 2, grade: 7 }), ValidationError);
  assert.throws(() => validateCreateStudent({ name: 'Иван', group_name: '478', course: 2, email: 'плохой' }), ValidationError);
});

test('validateUpdateStudent требует хотя бы одно поле', () => {
  assert.throws(() => validateUpdateStudent({}), ValidationError);
  assert.deepEqual(validateUpdateStudent({ grade: 4.9 }), { grade: 4.9 });
  assert.throws(() => validateUpdateStudent({ email: null }), ValidationError);
});

test('validateListOptions ограничивает limit и сортировку', () => {
  const options = validateListOptions({ limit: '5', offset: '10', sortBy: 'grade', sortOrder: 'desc' });
  assert.equal(options.limit, 5);
  assert.equal(options.offset, 10);
  assert.deepEqual(options.sort, { grade: -1, _id: 1 });
  assert.throws(() => validateListOptions({ limit: 500 }), ValidationError);
  assert.throws(() => validateListOptions({ sortBy: 'password' }), ValidationError);
  assert.throws(() => validateListOptions({ grade_min: 4, grade_max: 3 }), ValidationError);
});

test('validateGroupName и validateSearchQuery проверяют формат', () => {
  assert.equal(validateGroupName(' 482 '), '482');
  assert.throws(() => validateGroupName('48'), ValidationError);
  assert.equal(validateSearchQuery('  Иван '), 'Иван');
  assert.throws(() => validateSearchQuery('   '), ValidationError);
  assert.throws(() => validateObjectId('123'), ValidationError);
});

test('CacheService считает попадания, промахи и истечение TTL', () => {
  let now = 0;
  const cache = new CacheService({ ttlMs: 1000, now: () => now });
  assert.equal(cache.get('a'), undefined);
  cache.set('a', { value: 1 });
  assert.deepEqual(cache.get('a'), { value: 1 });
  now = 500;
  assert.deepEqual(cache.get('a'), { value: 1 });
  now = 1500;
  assert.equal(cache.get('a'), undefined);
  const stats = cache.stats();
  assert.equal(stats.hits, 2);
  assert.equal(stats.misses, 2);
  assert.equal(stats.size, 0);
  assert.equal(stats.ttlSeconds, 1);
});

test('MetricsService агрегирует операции и запросы', () => {
  const metrics = new MetricsService();
  metrics.recordQuery('find', 2, false);
  metrics.recordQuery('insertOne', 4, true);
  metrics.recordRequest(10, 200);
  metrics.recordRequest(20, 500);
  const result = metrics.getMetrics({ hitRate: 0.5 });
  assert.equal(result.operations, 2);
  assert.equal(result.errors, 1);
  assert.equal(result.requests, 2);
  assert.equal(result.httpErrors, 1);
  assert.equal(result.avgOperationTime, 3);
  assert.equal(result.avgResponseTime, 15);
  assert.equal(result.cacheHitRate, 0.5);
  assert.equal(result.byOperation.find.count, 1);
});

test('buildSeedStudents создаёт документы для групп 478–480', () => {
  const students = buildSeedStudents(20);
  assert.equal(students.length, 20);
  const groups = [...new Set(students.map((student) => student.group_name))].sort();
  assert.deepEqual(groups, ['478', '479', '480']);
});

test('GET /health возвращает статус сервиса и группы', async () => {
  const response = await request(app.url, 'GET', '/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.group, '478');
  assert.equal(response.body.database, 'lab23_478');
});

test('POST /api/students создаёт студента и возвращает 201', async () => {
  const response = await request(app.url, 'POST', '/api/students', {
    name: 'Тестовый Студент',
    group_name: '478',
    course: 2,
    grade: 4.6,
    email: `create.${Date.now()}@example.com`,
  });
  assert.equal(response.status, 201);
  assert.ok(response.body.data._id);
  assert.equal(response.body.data.name, 'Тестовый Студент');
});

test('POST /api/students отклоняет неверные данные с 400', async () => {
  const response = await request(app.url, 'POST', '/api/students', {
    name: 'И',
    group_name: '47',
    course: 9,
  });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('POST /api/students возвращает 409 при дубликате email', async () => {
  const email = `dup.${Date.now()}@example.com`;
  const first = await request(app.url, 'POST', '/api/students', {
    name: 'Первый Студент',
    group_name: '478',
    course: 2,
    grade: 4.2,
    email,
  });
  assert.equal(first.status, 201);
  const second = await request(app.url, 'POST', '/api/students', {
    name: 'Второй Студент',
    group_name: '478',
    course: 2,
    grade: 4.3,
    email,
  });
  assert.equal(second.status, 409);
  assert.equal(second.body.error.code, 'CONFLICT');
  assert.match(second.body.error.message, /email/);
});

test('GET /api/students поддерживает фильтры, сортировку и пагинацию', async () => {
  const created = await request(app.url, 'POST', '/api/students', {
    name: 'Фильтруемый Студент',
    group_name: '482',
    course: 3,
    grade: 4.99,
    email: `filter.${Date.now()}@example.com`,
  });
  assert.equal(created.status, 201);

  const response = await request(app.url, 'GET', '/api/students?group_name=482&sortBy=grade&sortOrder=desc&limit=5');
  assert.equal(response.status, 200);
  assert.ok(response.body.pagination.total >= 1);
  assert.equal(response.body.pagination.limit, 5);
  assert.ok(response.body.data.every((student) => student.group_name === '482'));
});

test('повторный GET /api/students отдаётся из кэша', async () => {
  const path = '/api/students?limit=2&sortBy=name&sortOrder=asc';
  const first = await request(app.url, 'GET', path);
  const second = await request(app.url, 'GET', path);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-cache'), 'MISS');
  assert.equal(second.headers.get('x-cache'), 'HIT');
  assert.deepEqual(second.body, first.body);
});

test('GET /api/students/:id возвращает студента, 400 и 404 для ошибок', async () => {
  const created = await request(app.url, 'POST', '/api/students', {
    name: 'Читаемый Студент',
    group_name: '478',
    course: 1,
    grade: 4.1,
    email: `read.${Date.now()}@example.com`,
  });
  const id = created.body.data._id;

  const found = await request(app.url, 'GET', `/api/students/${id}`);
  assert.equal(found.status, 200);
  assert.equal(found.body.data._id, id);

  const invalid = await request(app.url, 'GET', '/api/students/not-an-object-id');
  assert.equal(invalid.status, 400);

  const missing = await request(app.url, 'GET', '/api/students/0123456789abcdef01234567');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'STUDENT_NOT_FOUND');
});

test('PUT /api/students/:id обновляет поля и инвалидирует кэш', async () => {
  const email = `update.${Date.now()}@example.com`;
  const created = await request(app.url, 'POST', '/api/students', {
    name: 'Обновляемый Студент',
    group_name: '478',
    course: 2,
    grade: 4.0,
    email,
  });
  const id = created.body.data._id;

  const listPath = '/api/students?limit=100';
  await request(app.url, 'GET', listPath);

  const updated = await request(app.url, 'PUT', `/api/students/${id}`, { grade: 4.8, course: 3 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.grade, 4.8);
  assert.equal(updated.body.data.course, 3);

  const afterUpdate = await request(app.url, 'GET', listPath);
  assert.equal(afterUpdate.headers.get('x-cache'), 'MISS');
});

test('DELETE /api/students/:id удаляет студента', async () => {
  const created = await request(app.url, 'POST', '/api/students', {
    name: 'Удаляемый Студент',
    group_name: '478',
    course: 2,
    grade: 4.4,
    email: `delete.${Date.now()}@example.com`,
  });
  const id = created.body.data._id;
  const deleted = await request(app.url, 'DELETE', `/api/students/${id}`);
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.deleted, true);
  const missing = await request(app.url, 'GET', `/api/students/${id}`);
  assert.equal(missing.status, 404);
});

test('GET /api/students/stats считает агрегаты', async () => {
  const response = await request(app.url, 'GET', '/api/students/stats');
  assert.equal(response.status, 200);
  assert.ok(response.body.total >= 1);
  assert.ok(response.body.averageGrade !== null);
  assert.ok(Object.keys(response.body.byGroup).length >= 1);
});

test('GET /api/students/search использует текстовый индекс', async () => {
  await request(app.url, 'POST', '/api/students', {
    name: 'Поисковый Студент',
    group_name: '479',
    course: 2,
    grade: 4.3,
    email: `search.${Date.now()}@example.com`,
  });
  const response = await request(app.url, 'GET', '/api/students/search?q=Поисковый');
  assert.equal(response.status, 200);
  assert.ok(response.body.found >= 1);
  assert.ok(response.body.data[0].score > 0);
});

test('POST /api/students/batch создаёт пачку в транзакции', async () => {
  const stamp = Date.now();
  const response = await request(app.url, 'POST', '/api/students/batch', [
    { name: 'Батч Один', group_name: '478', course: 2, grade: 4.5, email: `batch1.${stamp}@example.com` },
    { name: 'Батч Два', group_name: '478', course: 2, grade: 4.6, email: `batch2.${stamp}@example.com` },
  ]);
  assert.equal(response.status, 201);
  assert.equal(response.body.inserted, 2);
  assert.equal(response.body.transaction, 'committed');
  assert.equal(await app.built.dao.count(), await app.rawDb.collection(app.collectionName).countDocuments());
});

test('POST /api/students/batch откатывает всю пачку при дубликате', async () => {
  const stamp = Date.now();
  const response = await request(app.url, 'POST', '/api/students/batch', [
    { name: 'Батч Первый', group_name: '478', course: 2, grade: 4.5, email: `rb1.${stamp}@example.com` },
    { name: 'Батч Дубликат', group_name: '478', course: 2, grade: 4.6, email: `rb1.${stamp}@example.com` },
  ]);
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'CONFLICT');
  const found = await app.rawDb
    .collection(app.collectionName)
    .countDocuments({ email: `rb1.${stamp}@example.com` });
  assert.equal(found, 0);
});

test('GET /api/metrics и /api/cache/stats отдают метрики', async () => {
  const metrics = await request(app.url, 'GET', '/api/metrics');
  assert.equal(metrics.status, 200);
  assert.ok(metrics.body.operations >= 1);
  assert.ok(metrics.body.requests >= 1);
  assert.ok(metrics.body.byOperation.find);

  const cache = await request(app.url, 'GET', '/api/cache/stats');
  assert.equal(cache.status, 200);
  assert.ok(cache.body.hits >= 1);
  assert.ok(cache.body.ttlSeconds >= 60);
});

test('неизвестный маршрут возвращает 404 в едином формате', async () => {
  const response = await request(app.url, 'GET', '/api/unknown');
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('Change Stream доставляет события в WebSocket-канал', async () => {
  const changes = [];
  const { createChangeStream } = require('../task5/streams/change-stream');
  const stream = createChangeStream({
    db: app.db,
    collectionName: app.collectionName,
    log: () => {},
    onEvent: (change) => changes.push(change.operationType),
  });
  try {
    const created = await request(app.url, 'POST', '/api/students', {
      name: 'Стримовый Студент',
      group_name: '478',
      course: 2,
      grade: 4.7,
      email: `stream.${Date.now()}@example.com`,
    });
    const arrived = await waitFor(() => changes.includes('insert'), { timeout: 8000 });
    assert.equal(arrived, true);
    assert.equal(created.status, 201);
  } finally {
    await stream.close();
  }
});
