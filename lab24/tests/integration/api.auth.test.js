'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createTestApp, login, auth } = require('../helpers/api');

describe('Аутентификация, JWT, роли и безопасность (интеграционные тесты)', () => {
  let context;
  let request;
  let adminToken;

  beforeAll(async () => {
    context = await createTestApp({ seed: true });
    request = context.request;
    adminToken = (await login(request, 'admin@student.example', 'Admin478!')).body.accessToken;
  });

  afterAll(async () => {
    await context.cleanup();
  });

  test('POST /api/auth/register: создание пользователя и bcrypt-хэш в БД', async () => {
    const response = await request.post('/api/auth/register').send({
      name: 'Анна Новая',
      email: 'Anna.New@Student.Example',
      password: 'Secret478!',
      group_name: '479',
      course: 1,
      age: 18,
    });
    expect(response.status).toBe(201);
    expect(response.headers['x-group']).toBe('478');
    expect(response.body.data).toMatchObject({
      name: 'Анна Новая',
      email: 'anna.new@student.example',
      group_name: '479',
      role: 'user',
    });
    expect(response.body.data.passwordHash).toBeUndefined();
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.refreshToken).toEqual(expect.any(String));
    expect(response.body.expiresIn).toBe(900);

    const stored = await context.db.collection('users').findOne({ email: 'anna.new@student.example' });
    expect(stored.passwordHash).toBeDefined();
    expect(stored.passwordHash).not.toBe('Secret478!');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(await bcrypt.compare('Secret478!', stored.passwordHash)).toBe(true);
    expect(await bcrypt.compare('wrong', stored.passwordHash)).toBe(false);
    expect(stored.refreshTokens).toHaveLength(1);

    const duplicate = await request.post('/api/auth/register').send({
      name: 'Анна Дубликат',
      email: 'anna.new@student.example',
      password: 'Secret478!',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe('Email already exists');
  });

  test('POST /api/auth/register: ошибки валидации и запрет самостоятельной выдачи роли', async () => {
    const invalid = await request.post('/api/auth/register').send({
      name: 'П',
      email: 'invalid-email',
      password: '123',
    });
    expect(invalid.status).toBe(400);
    const fields = Object.fromEntries(invalid.body.details.map((item) => [item.field, item.message]));
    expect(fields.name).toBe('минимум 2 символа');
    expect(fields.email).toBe('неверный формат');
    expect(fields.password).toBe('минимум 6 символов');

    const roleAttempt = await request.post('/api/auth/register').send({
      name: 'Почти Админ',
      email: 'role.attempt@student.example',
      password: 'Secret478!',
      role: 'admin',
    });
    expect(roleAttempt.status).toBe(400);

    const injection = await request.post('/api/auth/register').send({
      name: 'Инъекция',
      email: 'injection@student.example',
      password: 'Secret478!',
      $set: { role: 'admin' },
    });
    expect(injection.status).toBe(400);
  });

  test('POST /api/auth/login: успех, неверный пароль и неизвестный пользователь', async () => {
    const success = await request.post('/api/auth/login').send({
      email: 'anna.new@student.example',
      password: 'Secret478!',
    });
    expect(success.status).toBe(200);
    expect(success.body.data.email).toBe('anna.new@student.example');
    expect(success.body.data.passwordHash).toBeUndefined();
    expect(success.body.accessToken).toEqual(expect.any(String));

    const badPassword = await request.post('/api/auth/login').send({
      email: 'anna.new@student.example',
      password: 'Wrong478!',
    });
    expect(badPassword.status).toBe(401);
    expect(badPassword.body.error).toBe('Invalid credentials');

    const unknown = await request.post('/api/auth/login').send({
      email: 'nobody@student.example',
      password: 'Secret478!',
    });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error).toBe('Invalid credentials');

    const invalid = await request.post('/api/auth/login').send({ email: 'bad', password: '' });
    expect(invalid.status).toBe(400);

    const attempts = await request.get('/api/admin/login-attempts').set(auth(adminToken));
    expect(attempts.status).toBe(200);
    const failed = attempts.body.data.filter((item) => item.email === 'anna.new@student.example' && !item.success);
    expect(failed.length).toBeGreaterThanOrEqual(1);
    expect(failed[0].reason).toBe('wrong_password');
    expect(failed[0].user_agent).toBeDefined();
    expect(attempts.body.data.every((item) => item._id === undefined)).toBe(true);
  });

  test('Защищённые маршруты: 401 без токена, с неверным токеном и с refresh-токеном', async () => {
    const withoutToken = await request.post('/api/users').send({
      name: 'Нет Доступа',
      email: 'no.access@student.example',
      group_name: '478',
    });
    expect(withoutToken.status).toBe(401);
    expect(withoutToken.body).toEqual({ error: 'Unauthorized', status: 401 });

    const badScheme = await request
      .post('/api/users')
      .set('Authorization', 'Basic abc')
      .send({ name: 'Нет Доступа', email: 'no.access@student.example', group_name: '478' });
    expect(badScheme.status).toBe(401);

    const malformed = await request
      .post('/api/users')
      .set('Authorization', 'Bearer not-a-jwt')
      .send({ name: 'Нет Доступа', email: 'no.access@student.example', group_name: '478' });
    expect(malformed.status).toBe(401);

    const annaLogin = await login(request, 'anna.new@student.example', 'Secret478!');
    const refreshAsAccess = await request
      .post('/api/users')
      .set(auth(annaLogin.body.refreshToken))
      .send({ name: 'Нет Доступа', email: 'no.access@student.example', group_name: '478' });
    expect(refreshAsAccess.status).toBe(401);
  });

  test('Просроченный и поддельный access-токен: 401 с подсказкой refresh', async () => {
    const expired = jwt.sign(
      {
        userId: '507f1f77bcf86cd799439011',
        email: 'admin@student.example',
        role: 'admin',
        type: 'access',
      },
      context.config.jwt.accessSecret,
      { algorithm: 'HS256', expiresIn: -10 },
    );
    const expiredResponse = await request.get('/api/admin/users').set(auth(expired));
    expect(expiredResponse.status).toBe(401);
    expect(expiredResponse.body).toMatchObject({
      error: 'Token expired',
      status: 401,
      code: 'TOKEN_EXPIRED',
      action: 'refresh',
    });
    expect(expiredResponse.body.message).toContain('/api/auth/refresh');

    const forged = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', email: 'admin@student.example', role: 'admin', type: 'access' },
      'wrong-secret',
      { algorithm: 'HS256', expiresIn: 900 },
    );
    const forgedResponse = await request.get('/api/admin/users').set(auth(forged));
    expect(forgedResponse.status).toBe(401);
    expect(forgedResponse.body.error).toBe('Unauthorized');
  });

  test('POST /api/auth/refresh: ротация токенов и запрет повторного использования', async () => {
    const loginResponse = await login(request, 'anna.new@student.example', 'Secret478!');
    const oldRefresh = loginResponse.body.refreshToken;

    const refreshed = await request.post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    expect(refreshed.body.refreshToken).toEqual(expect.any(String));
    expect(refreshed.body.refreshToken).not.toBe(oldRefresh);
    const newAccessPayload = jwt.verify(refreshed.body.accessToken, context.config.jwt.accessSecret, {
      algorithms: ['HS256'],
    });
    expect(newAccessPayload).toMatchObject({ email: 'anna.new@student.example', type: 'access' });

    const reuse = await request.post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect(reuse.status).toBe(401);

    const created = await request
      .post('/api/users')
      .set(auth(refreshed.body.accessToken))
      .send({
        name: 'Через Новый Токен',
        email: 'refreshed.access@student.example',
        group_name: '478',
      });
    expect(created.status).toBe(201);

    const invalid = await request.post('/api/auth/refresh').send({ refreshToken: 'invalid' });
    expect(invalid.status).toBe(401);
    const empty = await request.post('/api/auth/refresh').send({});
    expect(empty.status).toBe(400);
  });

  test('POST /api/auth/logout: отзыв refresh-токена', async () => {
    const loginResponse = await login(request, 'anna.new@student.example', 'Secret478!');
    const token = loginResponse.body.refreshToken;

    const logout = await request.post('/api/auth/logout').send({ refreshToken: token });
    expect(logout.status).toBe(200);
    expect(logout.body.data).toEqual({ message: 'Logged out' });

    const afterLogout = await request.post('/api/auth/refresh').send({ refreshToken: token });
    expect(afterLogout.status).toBe(401);

    const logoutAgain = await request.post('/api/auth/logout').send({ refreshToken: token });
    expect(logoutAgain.status).toBe(200);
  });

  test('Роли: обычный пользователь получает 403 на admin-маршрутах', async () => {
    const annaLogin = await login(request, 'anna.new@student.example', 'Secret478!');
    const forbidden = await request.get('/api/admin/users').set(auth(annaLogin.body.accessToken));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error).toBe('Forbidden: admin role required');

    const forbiddenAttempts = await request
      .get('/api/admin/login-attempts')
      .set(auth(annaLogin.body.accessToken));
    expect(forbiddenAttempts.status).toBe(403);

    const admin = await request.get('/api/admin/users').set(auth(adminToken)).query({ limit: 3 });
    expect(admin.status).toBe(200);
    expect(admin.body.data).toHaveLength(3);
    expect(admin.body.data.every((user) => user.passwordHash === undefined)).toBe(true);
  });

  test('JWT: токены выпускаются с HS256 и корректными claims', async () => {
    const loginResponse = await login(request, 'admin@student.example', 'Admin478!');
    const decodedAccess = jwt.verify(loginResponse.body.accessToken, context.config.jwt.accessSecret, {
      algorithms: ['HS256'],
    });
    expect(decodedAccess).toMatchObject({ email: 'admin@student.example', role: 'admin', type: 'access' });
    expect(decodedAccess.exp - decodedAccess.iat).toBe(900);
    const decodedRefresh = jwt.verify(loginResponse.body.refreshToken, context.config.jwt.refreshSecret, {
      algorithms: ['HS256'],
    });
    expect(decodedRefresh).toMatchObject({ email: 'admin@student.example', role: 'admin', type: 'refresh' });
    expect(decodedRefresh.jti).toEqual(expect.any(String));
    expect(decodedRefresh.exp - decodedRefresh.iat).toBe(604800);
  });
});
