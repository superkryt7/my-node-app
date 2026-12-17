'use strict';

const os = require('os');
const path = require('path');
const { createTestApp, login, auth } = require('../helpers/api');

const UPLOADS_DIR = path.join(os.tmpdir(), 'lab24-test-uploads');

describe('REST API пользователей (интеграционные тесты)', () => {
  let context;
  let request;
  let adminToken;
  let userToken;
  let ivanUser;
  let mariaUser;

  beforeAll(async () => {
    context = await createTestApp({ seed: true, uploadsDir: UPLOADS_DIR });
    request = context.request;
    const adminLogin = await login(request, 'admin@student.example', 'Admin478!');
    const userLogin = await login(request, 'ivan.ivanov@student.example', 'User478!');
    const mariaLogin = await login(request, 'maria.petrova@student.example', 'User478!');
    adminToken = adminLogin.body.accessToken;
    userToken = userLogin.body.accessToken;
    ivanUser = userLogin.body.data;
    mariaUser = mariaLogin.body.data;
  });

  afterAll(async () => {
    await context.cleanup();
  });

  test('health, ready, metrics, swagger и X-Group', async () => {
    const health = await request.get('/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-group']).toBe('478');
    expect(health.body).toMatchObject({ status: 'ok', db: 'connected', group: '478' });

    const ready = await request.get('/ready');
    expect(ready.status).toBe(200);
    expect(ready.body).toEqual({ status: 'ready', db: 'connected' });

    const metrics = await request.get('/metrics');
    expect(metrics.status).toBe(200);
    expect(metrics.headers['content-type']).toContain('text/plain');
    expect(metrics.text).toContain('http_requests_total');

    const docs = await request.get('/api-docs');
    expect(docs.status).toBe(200);
    expect(docs.headers['content-type']).toContain('text/html');
    expect(docs.text).toContain('SwaggerUIBundle');

    const spec = await request.get('/api-docs.json');
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toBe('3.0.3');
    expect(spec.body.paths['/api/users']).toBeDefined();

    const css = await request.get('/api-docs/swagger-ui.css');
    expect(css.status).toBe(200);
    expect(css.headers['content-type']).toContain('text/css');

    const missingAsset = await request.get('/api-docs/missing.css');
    expect(missingAsset.status).toBe(404);
  });

  test('безопасность: helmet, CORS и 404', async () => {
    const response = await request.get('/api/users').set('Origin', 'http://localhost:3000');
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(response.headers['content-security-policy']).toBeDefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');

    const preflight = await request.options('/api/users').set('Origin', 'http://evil.example');
    expect(preflight.status).toBe(403);

    const notFound = await request.get('/api/unknown');
    expect(notFound.status).toBe(404);
    expect(notFound.body).toMatchObject({ error: 'Not Found', status: 404 });
    expect(notFound.headers['x-group']).toBe('478');
  });

  test('GET /api/users: пагинация по умолчанию', async () => {
    const response = await request.get('/api/users');
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(10);
    expect(response.body.pagination).toEqual({ total: 100, page: 1, limit: 10, pages: 10 });
    for (const user of response.body.data) {
      expect(user.passwordHash).toBeUndefined();
      expect(user.refreshTokens).toBeUndefined();
    }
  });

  test('GET /api/users: фильтры, диапазон возраста, сортировка и пагинация', async () => {
    const params = { group_name: '478', course: 1, age_min: 18, age_max: 25, sort: '-age' };
    const firstPage = await request.get('/api/users').query({ ...params, page: 1, limit: 3 });
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.data).toHaveLength(3);
    expect(firstPage.body.pagination).toMatchObject({ page: 1, limit: 3 });
    expect(firstPage.body.pagination.total).toBeGreaterThan(3);

    const secondPage = await request.get('/api/users').query({ ...params, page: 2, limit: 3 });
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.data.length).toBeGreaterThan(0);
    expect(secondPage.body.pagination).toMatchObject({ page: 2, limit: 3 });
    expect(secondPage.body.pagination.total).toBe(firstPage.body.pagination.total);
    const firstIds = new Set(firstPage.body.data.map((user) => user._id));
    for (const user of secondPage.body.data) expect(firstIds.has(user._id)).toBe(false);

    const ages = [...firstPage.body.data, ...secondPage.body.data].map((user) => user.age);
    expect(ages).toEqual([...ages].sort((left, right) => right - left));
    for (const user of [...firstPage.body.data, ...secondPage.body.data]) {
      expect(user.group_name).toBe('478');
      expect(user.course).toBe(1);
      expect(user.age).toBeGreaterThanOrEqual(18);
      expect(user.age).toBeLessThanOrEqual(25);
    }

    const group478 = await request.get('/api/users').query({ group_name: '478', limit: 100 });
    expect(group478.body.pagination.total).toBe(40);
    const course1 = await request.get('/api/users').query({ course: 1, limit: 100 });
    expect(course1.body.pagination.total).toBe(30);
  });

  test('GET /api/users: ошибки валидации query', async () => {
    const cases = [
      { page: 0 },
      { limit: 101 },
      { group_name: '999' },
      { sort: 'passwordHash' },
      { age_min: 30, age_max: 20 },
      { unknown: 'x' },
    ];
    for (const query of cases) {
      const response = await request.get('/api/users').query(query);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation failed');
      expect(Array.isArray(response.body.details)).toBe(true);
    }
  });

  test('GET /api/users/search: текстовый поиск', async () => {
    const response = await request.get('/api/users/search').query({ q: 'Иван' });
    expect(response.status).toBe(200);
    expect(response.body.found).toBeGreaterThan(0);
    expect(response.body.data.length).toBe(response.body.found);
    for (const user of response.body.data) {
      expect(user.passwordHash).toBeUndefined();
    }

    const invalid = await request.get('/api/users/search').query({ q: 'И' });
    expect(invalid.status).toBe(400);
  });

  test('GET /api/users/stats: агрегированная статистика', async () => {
    const response = await request.get('/api/users/stats');
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(100);
    expect(response.body.byGroup).toEqual({ 478: 40, 479: 35, 480: 25 });
    expect(response.body.byCourse).toEqual({ 1: 30, 2: 35, 3: 20, 4: 15 });
    expect(response.body.averageAge).toBeGreaterThan(0);
  });

  test('GET /api/users/export: CSV и JSON', async () => {
    const csv = await request.get('/api/users/export');
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['x-total-count']).toBe('100');
    const lines = csv.text.trim().split('\n');
    expect(lines[0]).toBe('_id,name,email,group_name,age,course,role,created_at');
    expect(lines).toHaveLength(101);

    const json = await request.get('/api/users/export').query({ format: 'json' });
    expect(json.status).toBe(200);
    expect(json.body.count).toBe(100);
    expect(json.body.data).toHaveLength(100);

    const invalid = await request.get('/api/users/export').query({ format: 'xml' });
    expect(invalid.status).toBe(400);
  });

  test('GET /api/users/:id: найден, некорректный и отсутствующий идентификатор', async () => {
    const found = await request.get(`/api/users/${ivanUser._id}`);
    expect(found.status).toBe(200);
    expect(found.body.data.email).toBe('ivan.ivanov@student.example');

    const invalid = await request.get('/api/users/not-an-object-id');
    expect(invalid.status).toBe(404);

    const missing = await request.get('/api/users/507f1f77bcf86cd799439011');
    expect(missing.status).toBe(404);
  });

  test('POST /api/users: авторизация, валидация, уникальность email и роли', async () => {
    const unauthorized = await request.post('/api/users').send({
      name: 'Без Токена',
      email: 'no-token@student.example',
      group_name: '478',
    });
    expect(unauthorized.status).toBe(401);

    const invalid = await request
      .post('/api/users')
      .set(auth(userToken))
      .send({ name: 'П', email: 'bad', group_name: '999', age: 10 });
    expect(invalid.status).toBe(400);
    const fields = Object.fromEntries(invalid.body.details.map((item) => [item.field, item.message]));
    expect(fields.name).toBe('минимум 2 символа');
    expect(fields.email).toBe('неверный формат');
    expect(fields.group_name).toMatch(/478–482/);

    const injection = await request
      .post('/api/users')
      .set(auth(userToken))
      .send({ name: 'Инъекция', email: 'inject@student.example', group_name: '478', $where: '1' });
    expect(injection.status).toBe(400);

    const created = await request.post('/api/users').set(auth(userToken)).send({
      name: 'Новый Пользователь',
      email: 'new.user@student.example',
      group_name: '479',
      age: 21,
      course: 2,
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ email: 'new.user@student.example', role: 'user' });
    expect(created.body.data.passwordHash).toBeUndefined();

    const duplicate = await request.post('/api/users').set(auth(userToken)).send({
      name: 'Дубликат',
      email: 'new.user@student.example',
      group_name: '479',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe('Email already exists');

    const forbiddenRole = await request.post('/api/users').set(auth(userToken)).send({
      name: 'Почти Админ',
      email: 'almost.admin@student.example',
      group_name: '478',
      role: 'admin',
    });
    expect(forbiddenRole.status).toBe(403);

    const adminCreated = await request.post('/api/users').set(auth(adminToken)).send({
      name: 'Новый Админ',
      email: 'new.admin@student.example',
      group_name: '478',
      role: 'admin',
    });
    expect(adminCreated.status).toBe(201);
    expect(adminCreated.body.data.role).toBe('admin');
  });

  test('PUT /api/users/:id: владелец, чужой пользователь, admin и роли', async () => {
    const updated = await request
      .put(`/api/users/${ivanUser._id}`)
      .set(auth(userToken))
      .send({ name: 'Иван Обновлённый', course: 4 });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ name: 'Иван Обновлённый', course: 4 });

    const forbidden = await request
      .put(`/api/users/${ivanUser._id}`)
      .set(auth((await login(request, 'maria.petrova@student.example', 'User478!')).body.accessToken))
      .send({ name: 'Чужое Изменение' });
    expect(forbidden.status).toBe(403);

    const roleChange = await request
      .put(`/api/users/${ivanUser._id}`)
      .set(auth(userToken))
      .send({ role: 'admin' });
    expect(roleChange.status).toBe(403);

    const adminUpdate = await request
      .put(`/api/users/${mariaUser._id}`)
      .set(auth(adminToken))
      .send({ role: 'moderator' });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.data.role).toBe('moderator');

    const duplicate = await request
      .put(`/api/users/${mariaUser._id}`)
      .set(auth(adminToken))
      .send({ email: 'ivan.ivanov@student.example' });
    expect(duplicate.status).toBe(409);

    const empty = await request.put(`/api/users/${ivanUser._id}`).set(auth(userToken)).send({});
    expect(empty.status).toBe(400);

    const missing = await request
      .put('/api/users/507f1f77bcf86cd799439011')
      .set(auth(adminToken))
      .send({ name: 'Нет Пользователя' });
    expect(missing.status).toBe(404);
  });

  test('DELETE /api/users/:id: soft delete и права', async () => {
    const created = await request.post('/api/users').set(auth(adminToken)).send({
      name: 'Удаляемый Пользователь',
      email: 'delete.target@student.example',
      group_name: '480',
      password: 'Delete478!',
    });
    expect(created.status).toBe(201);
    const targetId = created.body.data._id;

    const mariaToken = (await login(request, 'maria.petrova@student.example', 'User478!')).body.accessToken;
    const forbidden = await request.delete(`/api/users/${targetId}`).set(auth(mariaToken));
    expect(forbidden.status).toBe(403);

    const targetLogin = await login(request, 'delete.target@student.example', 'Delete478!');
    expect(targetLogin.status).toBe(200);
    const deleted = await request.delete(`/api/users/${targetId}`).set(auth(targetLogin.body.accessToken));
    expect(deleted.status).toBe(200);
    expect(deleted.body.data._id).toBe(targetId);
    expect(deleted.body.data.deleted_at).toBeDefined();

    const afterDelete = await request.get(`/api/users/${targetId}`);
    expect(afterDelete.status).toBe(404);

    const second = await request.post('/api/users').set(auth(adminToken)).send({
      name: 'Удаляемый Админом',
      email: 'delete.by.admin@student.example',
      group_name: '480',
    });
    const adminDeleted = await request.delete(`/api/users/${second.body.data._id}`).set(auth(adminToken));
    expect(adminDeleted.status).toBe(200);
  });

  test('POST /api/users/import: только admin, частичный импорт и ошибки', async () => {
    const forbidden = await request
      .post('/api/users/import')
      .set(auth(userToken))
      .send({ users: [] });
    expect(forbidden.status).toBe(403);

    const imported = await request
      .post('/api/users/import')
      .set(auth(adminToken))
      .send({
        users: [
          { name: 'Импорт Первый', email: 'import.one@student.example', group_name: '480', age: 19, course: 1 },
          { name: 'Импорт Второй', email: 'import.two@student.example', group_name: '480', age: 20, course: 2 },
          { name: 'Дубликат', email: 'admin@student.example', group_name: '478' },
        ],
      });
    expect(imported.status).toBe(201);
    expect(imported.body.data).toMatchObject({ total: 3, imported: 2, skipped: 1 });
    expect(imported.body.data.errors[0]).toMatchObject({ index: 2, reason: 'Email already exists' });

    const invalid = await request.post('/api/users/import').set(auth(adminToken)).send({ users: [] });
    expect(invalid.status).toBe(400);
  });

  test('POST /api/users/:id/avatar и раздача файла', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const uploaded = await request
      .post(`/api/users/${ivanUser._id}/avatar`)
      .set(auth(userToken))
      .attach('avatar', png, { filename: 'avatar.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);
    expect(uploaded.body.data.avatar).toMatch(/^\/uploads\/avatars\/.+\.png$/);

    const file = await request.get(uploaded.body.data.avatar);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.body.length).toBe(png.length);

    const wrongType = await request
      .post(`/api/users/${ivanUser._id}/avatar`)
      .set(auth(userToken))
      .attach('avatar', Buffer.from('plain'), { filename: 'note.txt', contentType: 'text/plain' });
    expect(wrongType.status).toBe(400);

    const noFile = await request.post(`/api/users/${ivanUser._id}/avatar`).set(auth(userToken));
    expect(noFile.status).toBe(400);

    const forbidden = await request
      .post(`/api/users/${ivanUser._id}/avatar`)
      .set(auth((await login(request, 'maria.petrova@student.example', 'User478!')).body.accessToken))
      .attach('avatar', png, { filename: 'avatar.png', contentType: 'image/png' });
    expect(forbidden.status).toBe(403);
  });

  test('GET /api/admin/users и /api/admin/login-attempts: только admin', async () => {
    await login(request, 'ivan.ivanov@student.example', 'wrong-password');
    const forbidden = await request.get('/api/admin/users').set(auth(userToken));
    expect(forbidden.status).toBe(403);

    const users = await request.get('/api/admin/users').set(auth(adminToken)).query({ limit: 5 });
    expect(users.status).toBe(200);
    expect(users.body.data).toHaveLength(5);
    expect(users.body.pagination).toMatchObject({ page: 1, limit: 5 });

    const attempts = await request.get('/api/admin/login-attempts').set(auth(adminToken));
    expect(attempts.status).toBe(200);
    expect(attempts.body.total).toBeGreaterThan(0);
    expect(attempts.body.data.some((item) => item.success === false)).toBe(true);

    const unauthorized = await request.get('/api/admin/users');
    expect(unauthorized.status).toBe(401);
  });

  test('rate limiting возвращает 429 при превышении лимита', async () => {
    const limited = await createTestApp({
      seed: false,
      rateLimit: { max: 1, windowMs: 60000 },
    });
    try {
      const first = await limited.request.get('/api/users');
      expect(first.status).toBe(200);
      const second = await limited.request.get('/api/users');
      expect(second.status).toBe(429);
      expect(second.body).toEqual({ error: 'Too many requests', status: 429 });
      expect(second.headers['retry-after']).toBeDefined();
    } finally {
      await limited.cleanup();
    }
  });
});
