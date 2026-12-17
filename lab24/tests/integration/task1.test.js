'use strict';

const supertest = require('supertest');
const { createTestContext } = require('../helpers/db');
const { createApp, createErrorMiddleware, start } = require('../../task1/app');
const TaskUser = require('../../task1/models/user');

describe('ЛР24, задание 1: базовый CRUD API на Koa.js + MongoDB', () => {
  let context;
  let app;
  let request;
  let createdUser;

  beforeAll(async () => {
    context = await createTestContext('task1');
    app = await createApp(context.db, { group: '478' });
    request = supertest(app.callback());
  });

  afterAll(async () => {
    await context.cleanup();
  });

  test('X-Group: 478 и пустой список пользователей', async () => {
    const response = await request.get('/api/users');
    expect(response.status).toBe(200);
    expect(response.headers['x-group']).toBe('478');
    expect(response.body).toEqual({ data: [] });
  });

  test('POST /api/users: создание пользователя', async () => {
    const response = await request.post('/api/users').send({
      name: '  Иван Иванов  ',
      email: 'Ivan.Ivanov@Student.Example',
      group_name: '478',
      age: 20,
      course: 2,
    });
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      name: 'Иван Иванов',
      email: 'ivan.ivanov@student.example',
      group_name: '478',
      age: 20,
      course: 2,
    });
    expect(response.body.data._id).toMatch(/^[0-9a-f]{24}$/);
    expect(response.body.data.created_at).toBeDefined();
    expect(response.body.data.updated_at).toBeDefined();
    expect(response.body.data.deleted_at).toBeNull();
    createdUser = response.body.data;

    const second = await request.post('/api/users').send({
      name: 'Мария Петрова',
      email: 'maria.petrova@student.example',
      group_name: '479',
    });
    expect(second.status).toBe(201);
    expect(second.body.data.age).toBeUndefined();
    expect(second.body.data.course).toBeUndefined();
  });

  test('POST /api/users: ошибки валидации 400 со списком полей', async () => {
    const empty = await request.post('/api/users').send({});
    expect(empty.status).toBe(400);
    expect(empty.body.error).toBe('Validation failed');
    const emptyFields = Object.fromEntries(empty.body.details.map((item) => [item.field, item.message]));
    expect(emptyFields).toMatchObject({
      name: 'обязательное поле',
      email: 'обязательное поле',
      group_name: 'обязательное поле',
    });

    const invalid = await request.post('/api/users').send({
      name: 'П',
      email: 'invalid',
      group_name: '999',
      age: 15,
      course: 5,
    });
    expect(invalid.status).toBe(400);
    const fields = Object.fromEntries(invalid.body.details.map((item) => [item.field, item.message]));
    expect(fields.name).toBe('минимум 2 символа');
    expect(fields.email).toBe('неверный формат');
    expect(fields.group_name).toMatch(/478–482/);
    expect(fields.age).toBe('минимум 16');
    expect(fields.course).toBe('максимум 4');

    const wrongTypes = await request.post('/api/users').send({
      name: 123,
      email: 456,
      group_name: 478,
      age: '20',
      course: 2.5,
    });
    expect(wrongTypes.status).toBe(400);
    const typeFields = Object.fromEntries(wrongTypes.body.details.map((item) => [item.field, item.message]));
    expect(typeFields.name).toBe('должно быть строкой');
    expect(typeFields.email).toBe('неверный формат');
    expect(typeFields.group_name).toMatch(/3 цифры/);
    expect(typeFields.age).toBe('целое число от 16 до 100');
    expect(typeFields.course).toBe('целое число от 1 до 4');

    const tooLong = await request.post('/api/users').send({
      name: 'а'.repeat(101),
      email: 'long@student.example',
      group_name: '478',
      age: 101,
      course: 0,
    });
    expect(tooLong.status).toBe(400);
    const longFields = Object.fromEntries(tooLong.body.details.map((item) => [item.field, item.message]));
    expect(longFields.name).toBe('максимум 100 символов');
    expect(longFields.age).toBe('максимум 100');
    expect(longFields.course).toBe('минимум 1');
  });

  test('POST /api/users: некорректный JSON и дубликат email', async () => {
    const badJson = await request
      .post('/api/users')
      .set('Content-Type', 'application/json')
      .send('{"name": "Битый JSON"');
    expect(badJson.status).toBe(400);
    expect(badJson.body).toEqual({ error: 'Invalid JSON body', status: 400 });

    const duplicate = await request.post('/api/users').send({
      name: 'Дубликат',
      email: 'IVAN.IVANOV@student.example',
      group_name: '478',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual({ error: 'Email already exists', status: 409 });
  });

  test('GET /api/users и GET /api/users/:id', async () => {
    const list = await request.get('/api/users');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data[0].email).toBe('ivan.ivanov@student.example');
    expect(list.body.data[1].email).toBe('maria.petrova@student.example');

    const single = await request.get(`/api/users/${createdUser._id}`);
    expect(single.status).toBe(200);
    expect(single.body.data.email).toBe('ivan.ivanov@student.example');

    const invalidId = await request.get('/api/users/not-an-object-id');
    expect(invalidId.status).toBe(404);
    expect(invalidId.body).toEqual({ error: 'User not found', status: 404 });

    const missing = await request.get('/api/users/507f1f77bcf86cd799439011');
    expect(missing.status).toBe(404);
  });

  test('PUT /api/users/:id: обновление и ошибки', async () => {
    const updated = await request.put(`/api/users/${createdUser._id}`).send({
      name: 'Иван Обновлённый',
      age: 21,
      course: 3,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      name: 'Иван Обновлённый',
      age: 21,
      course: 3,
      email: 'ivan.ivanov@student.example',
    });

    const emailUpdated = await request
      .put(`/api/users/${createdUser._id}`)
      .send({ email: 'ivan.new@student.example' });
    expect(emailUpdated.status).toBe(200);
    expect(emailUpdated.body.data.email).toBe('ivan.new@student.example');

    const empty = await request.put(`/api/users/${createdUser._id}`).send({});
    expect(empty.status).toBe(400);
    expect(empty.body.details[0].message).toBe('нужно передать хотя бы одно поле');

    const onlyNull = await request.put(`/api/users/${createdUser._id}`).send({ age: null });
    expect(onlyNull.status).toBe(400);

    const invalid = await request.put(`/api/users/${createdUser._id}`).send({ name: 'П', email: 'bad', group_name: '000' });
    expect(invalid.status).toBe(400);
    const fields = Object.fromEntries(invalid.body.details.map((item) => [item.field, item.message]));
    expect(fields.name).toBe('минимум 2 символа');
    expect(fields.email).toBe('неверный формат');
    expect(fields.group_name).toBe('формат группы: 3 цифры (478–482)');

    const duplicate = await request
      .put(`/api/users/${createdUser._id}`)
      .send({ email: 'maria.petrova@student.example' });
    expect(duplicate.status).toBe(409);

    const sameEmail = await request
      .put(`/api/users/${createdUser._id}`)
      .send({ email: 'ivan.new@student.example', name: 'Иван Ещё Раз' });
    expect(sameEmail.status).toBe(200);
    expect(sameEmail.body.data.name).toBe('Иван Ещё Раз');

    const invalidId = await request.put('/api/users/bad-id').send({ name: 'Иван' });
    expect(invalidId.status).toBe(404);

    const missing = await request.put('/api/users/507f1f77bcf86cd799439011').send({ name: 'Иван' });
    expect(missing.status).toBe(404);

    const existing = await TaskUser.findById(createdUser._id);
    expect(existing.name).toBe('Иван Ещё Раз');
    const byEmail = await TaskUser.findByEmail('  IVAN.NEW@STUDENT.EXAMPLE ');
    expect(String(byEmail._id)).toBe(createdUser._id);
  });

  test('DELETE /api/users/:id и 404 для неизвестного маршрута', async () => {
    const deleted = await request.delete(`/api/users/${createdUser._id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data._id).toBe(createdUser._id);

    const again = await request.get(`/api/users/${createdUser._id}`);
    expect(again.status).toBe(404);
    const repeated = await request.delete(`/api/users/${createdUser._id}`);
    expect(repeated.status).toBe(404);
    const badId = await request.delete('/api/users/bad-id');
    expect(badId.status).toBe(404);

    const list = await request.get('/api/users');
    expect(list.body.data).toHaveLength(1);

    const notFound = await request.get('/api/unknown');
    expect(notFound.status).toBe(404);
    expect(notFound.body).toEqual({ error: 'Not Found', status: 404 });
    expect(notFound.headers['x-group']).toBe('478');
  });

  test('Модель task1: ensureIndexes, findAll, update/delete с некорректным id', async () => {
    expect(await TaskUser.findById(null)).toBeNull();
    expect(await TaskUser.findById('bad')).toBeNull();
    await expect(TaskUser.update('bad', { name: 'Иван' })).rejects.toMatchObject({ status: 404 });
    await expect(TaskUser.delete('bad')).rejects.toMatchObject({ status: 404 });
    await expect(TaskUser.create({ name: 'Иван', email: 'maria.petrova@student.example', group_name: '478' })).rejects.toMatchObject({
      status: 409,
    });
    const found = await TaskUser.findByEmail('ivan.ivanov@student.example');
    expect(found).toBeNull();
    await TaskUser.ensureIndexes();
  });

  test('createErrorMiddleware: 500 скрывает детали и пишет в консоль', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const middleware = createErrorMiddleware();
    const ctx = { status: 200, body: null };
    await middleware(ctx, async () => {
      throw new Error('Секретная внутренняя ошибка');
    });
    expect(ctx.status).toBe(500);
    expect(ctx.body).toEqual({ error: 'Internal server error', status: 500 });
    expect(errorSpy).toHaveBeenCalledWith('[ERROR]', 'Секретная внутренняя ошибка');
    errorSpy.mockRestore();
  });

  test('Модель task1 без подключённой коллекции выбрасывает ошибку', () => {
    const original = TaskUser.collection;
    TaskUser.collection = null;
    expect(() => TaskUser.getCollection()).toThrow(/Коллекция users не подключена/);
    TaskUser.collection = original;
  });

  test('start: подключение к MongoDB, запуск HTTP-сервера и остановка', async () => {
    const savedUri = process.env.LAB24_MONGODB_URI;
    const savedDb = process.env.LAB24_MONGO_DB;
    const savedTask1Db = process.env.LAB24_TASK1_DB;
    const savedPort = process.env.PORT;
    process.env.LAB24_MONGODB_URI = context.uri;
    process.env.LAB24_MONGO_DB = context.dbName;
    process.env.LAB24_TASK1_DB = context.dbName;
    process.env.PORT = '0';
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    let instance;
    try {
      instance = await start({ group: '479' });
      expect(instance.port).toBeGreaterThan(0);
      expect(logSpy).toHaveBeenCalledWith('[INFO] MongoDB подключена');
      expect(logSpy).toHaveBeenCalledWith(`[INFO] База данных: ${context.dbName}`);
      expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('[INFO] Koa-сервер на порту'));
      expect(logSpy).toHaveBeenCalledWith('[INFO] Группа: 479');
      const response = await fetch(`http://127.0.0.1:${instance.port}/api/users`);
      expect(response.status).toBe(200);
      expect(response.headers.get('x-group')).toBe('479');
      const body = await response.json();
      expect(Array.isArray(body.data)).toBe(true);
    } finally {
      if (instance) await instance.stop();
      logSpy.mockRestore();
      if (savedUri === undefined) delete process.env.LAB24_MONGODB_URI;
      else process.env.LAB24_MONGODB_URI = savedUri;
      if (savedDb === undefined) delete process.env.LAB24_MONGO_DB;
      else process.env.LAB24_MONGO_DB = savedDb;
      if (savedTask1Db === undefined) delete process.env.LAB24_TASK1_DB;
      else process.env.LAB24_TASK1_DB = savedTask1Db;
      if (savedPort === undefined) delete process.env.PORT;
      else process.env.PORT = savedPort;
    }
  });
});
