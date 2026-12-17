'use strict';

const path = require('path');
const { getConfig, getClientOptions, buildMongoUri, envInt, envList, ALLOWED_GROUPS } = require('../../src/config');
const errors = require('../../src/utils/errors');
const serializers = require('../../src/utils/serializers');
const csv = require('../../src/utils/csv');
const validation = require('../../src/utils/validation');
const { createRateLimit } = require('../../src/middleware/rateLimit');
const { createCorsMiddleware } = require('../../src/middleware/security');
const { createMetrics, normalizePath } = require('../../src/middleware/metrics');
const { normalizeError, buildErrorBody, createErrorMiddleware } = require('../../src/middleware/error');
const { createRequestLogger } = require('../../src/middleware/logger');
const groupHeaderMiddleware = require('../../src/middleware/group');
const dbMiddleware = require('../../src/middleware/db');
const { requireRole } = require('../../src/middleware/role');
const { createAuthMiddleware } = require('../../src/middleware/auth');
const { validateBody, validateQuery, validationMiddleware } = require('../../src/middleware/validation');
const { createUploadsMiddleware } = require('../../src/middleware/staticFiles');
const { createMonitoringController, renderSwaggerHtml, SWAGGER_ASSETS } = require('../../src/controllers/monitoringController');
const { buildChangeNotification, WS_GROUP } = require('../../src/websocket');
const { getSwaggerSpec, buildSwaggerSpec, definition } = require('../../src/docs/swagger');
const { loadMigrations } = require('../../migrations/runner');
const { buildSeedUsers, DEMO_ACCOUNTS, TOTAL_USERS } = require('../../scripts/seed');
const { createFakeLogger, createFakeTokenService } = require('../helpers/fakes');

describe('config', () => {
  test('buildMongoUri собирает URI с авторизацией и параметрами', () => {
    expect(
      buildMongoUri({ user: 'student', password: 'p@ss', host: 'localhost', port: 27017, database: 'db', authSource: 'src', replicaSet: 'rs0' }),
    ).toBe('mongodb://student:p%40ss@localhost:27017/db?authSource=src&replicaSet=rs0');
    expect(buildMongoUri({ database: 'db1', replicaSet: '', authSource: '' })).toBe('mongodb://localhost:27017/db1');
    expect(buildMongoUri({ user: '', database: 'db2' })).toBe('mongodb://localhost:27017/db2?authSource=db2&replicaSet=rs0');
  });

  test('envInt и envList обрабатывают значения по умолчанию', () => {
    expect(envInt('LAB24_NO_SUCH_ENV', 7)).toBe(7);
    expect(envInt('NO_SUCH_PORT', 3000)).toBe(3000);
    expect(envList('LAB24_NO_SUCH_LIST', ['a'])).toEqual(['a']);
    process.env.LAB24_TEST_LIST = 'a, b ,c';
    expect(envList('LAB24_TEST_LIST', ['x'])).toEqual(['a', 'b', 'c']);
    delete process.env.LAB24_TEST_LIST;
    process.env.LAB24_TEST_EMPTY_LIST = ' , ';
    expect(envList('LAB24_TEST_EMPTY_LIST', ['x'])).toEqual(['x']);
    delete process.env.LAB24_TEST_EMPTY_LIST;
  });

  test('getConfig возвращает настройки и поддерживает overrides', () => {
    const config = getConfig({
      port: 3100,
      wsPort: 3101,
      group: '479',
      bcryptRounds: 4,
      logsDir: 'logs-test',
      uploadsDir: 'uploads-test',
      corsOrigins: ['http://a.test'],
      uri: 'mongodb://localhost:27017/custom',
      mongo: { database: 'custom', user: '', password: '', authSource: '' },
      jwt: { accessTtlSeconds: 60 },
      rateLimit: { max: 5 },
    });
    expect(config.port).toBe(3100);
    expect(config.wsPort).toBe(3101);
    expect(config.group).toBe('479');
    expect(config.bcryptRounds).toBe(4);
    expect(config.logsDir).toBe('logs-test');
    expect(config.uploadsDir).toBe('uploads-test');
    expect(config.corsOrigins).toEqual(['http://a.test']);
    expect(config.mongo.uri).toBe('mongodb://localhost:27017/custom');
    expect(config.mongo.database).toBe('custom');
    expect(config.jwt.accessTtlSeconds).toBe(60);
    expect(config.rateLimit.max).toBe(5);
    expect(config.rateLimit.windowMs).toBe(60000);
    expect(config.allowedGroups).toEqual(ALLOWED_GROUPS);
    expect(getClientOptions(config)).toMatchObject({
      appName: 'lab24-478',
      maxPoolSize: config.mongo.maxPoolSize,
      serverSelectionTimeoutMS: config.mongo.serverSelectionTimeoutMS,
    });
    expect(getClientOptions(config).runtimeAdapters.os).toBeDefined();
  });
});

describe('errors', () => {
  test('классы ошибок имеют статусы, детали и дополнительный контекст', () => {
    expect(new errors.AppError('x', 500)).toMatchObject({ message: 'x', status: 500 });
    expect(new errors.ValidationError([{ field: 'name', message: 'bad' }])).toMatchObject({
      message: 'Validation failed',
      status: 400,
      details: [{ field: 'name', message: 'bad' }],
    });
    expect(new errors.NotFoundError().status).toBe(404);
    expect(new errors.ConflictError().status).toBe(409);
    expect(new errors.UnauthorizedError('Token expired', { code: 'TOKEN_EXPIRED', action: 'refresh', hint: 'Обновите' })).toMatchObject({
      status: 401,
      code: 'TOKEN_EXPIRED',
      action: 'refresh',
      hint: 'Обновите',
    });
    expect(new errors.ForbiddenError().status).toBe(403);
    expect(new errors.TooManyRequestsError().status).toBe(429);
    expect(errors.mapMongoError({ code: 11000 })).toBeInstanceOf(errors.ConflictError);
    expect(errors.mapMongoError({ code: 121 })).toBeNull();
    expect(errors.AppError).toBeDefined();
  });
});

describe('serializers и csv', () => {
  test('toPublicUser скрывает секреты и служебные поля', () => {
    const user = {
      _id: { toString: () => '507f1f77bcf86cd799439011' },
      name: 'Иван',
      passwordHash: 'hash',
      refreshTokens: ['x'],
      deleted_at: new Date(),
      deleted_by: 'admin',
      email: 'a@b.c',
    };
    const result = serializers.toPublicUser(user);
    expect(result).toEqual({ _id: '507f1f77bcf86cd799439011', name: 'Иван', email: 'a@b.c' });
    expect(serializers.toPublicUser(null)).toBeNull();
    expect(serializers.normalizeEmail('  A@B.C ')).toBe('a@b.c');
    expect(serializers.normalizeEmail(undefined)).toBe('');
  });

  test('toCsv и escapeCsv корректно экранируют значения', () => {
    expect(csv.escapeCsv(null)).toBe('');
    expect(csv.escapeCsv(undefined)).toBe('');
    expect(csv.escapeCsv('простое')).toBe('простое');
    expect(csv.escapeCsv('a,b')).toBe('"a,b"');
    expect(csv.escapeCsv('a"b')).toBe('"a""b"');
    expect(csv.escapeCsv('a\nb')).toBe('"a\nb"');
    expect(csv.escapeCsv(new Date('2026-01-01T00:00:00.000Z'))).toContain('2026-01-01T00:00:00.000Z');
    const text = csv.toCsv([{ a: 1, b: 'x,y' }, { a: 2, b: null }], ['a', 'b']);
    expect(text).toBe('a,b\n1,"x,y"\n2,\n');
  });
});

describe('Joi-валидация', () => {
  const validCreate = {
    name: 'Иван Иванов',
    email: 'ivan@student.example',
    group_name: '478',
    age: 20,
    course: 2,
  };

  function errorMessages(fn) {
    try {
      fn();
      return '';
    } catch (error) {
      return (error.details || []).map((detail) => detail.message).join(' | ');
    }
  }

  function expectValidationError(schema, data, pattern) {
    expect(() => validation.validateJoi(schema, data)).toThrow(errors.ValidationError);
    expect(errorMessages(() => validation.validateJoi(schema, data))).toMatch(pattern);
  }

  test('createUserSchema принимает валидные данные и отклоняет неизвестные поля', () => {
    expect(validation.validateJoi(validation.createUserSchema, validCreate)).toEqual(validCreate);
    expect(() => validation.validateJoi(validation.createUserSchema, { ...validCreate, extra: 1 })).toThrow(errors.ValidationError);
    expect(ALLOWED_GROUPS).toEqual(['478', '479', '480', '481', '482']);
  });

  test('createUserSchema сообщает об ошибках обязательных полей и форматов', () => {
    try {
      validation.validateJoi(validation.createUserSchema, { name: 'П', email: 'invalid', group_name: '47', age: 15, course: 5 });
      throw new Error('ожидалась ошибка');
    } catch (error) {
      expect(error).toBeInstanceOf(errors.ValidationError);
      const fields = Object.fromEntries(error.details.map((item) => [item.field, item.message]));
      expect(fields.name).toBe('минимум 2 символа');
      expect(fields.email).toBe('неверный формат');
      expect(fields.group_name).toMatch(/3 цифры/);
      expect(fields.age).toBe('минимум 16');
      expect(fields.course).toBe('максимум 4');
    }
    try {
      validation.validateJoi(validation.createUserSchema, { ...validCreate, group_name: '483', age: 101, course: 0 });
      throw new Error('ожидалась ошибка');
    } catch (error) {
      const fields = Object.fromEntries(error.details.map((item) => [item.field, item.message]));
      expect(fields.group_name).toMatch(/478–482/);
      expect(fields.age).toBe('максимум 100');
      expect(fields.course).toBe('минимум 1');
    }
    try {
      validation.validateJoi(validation.createUserSchema, {});
      throw new Error('ожидалась ошибка');
    } catch (error) {
      const fields = Object.fromEntries(error.details.map((item) => [item.field, item.message]));
      expect(fields.name).toBe('обязательное поле');
      expect(fields.email).toBe('обязательное поле');
      expect(fields.group_name).toBe('обязательное поле');
    }
  });

  test('updateUserSchema требует хотя бы одно поле и валидирует переданные', () => {
    expect(validation.validateJoi(validation.updateUserSchema, { name: 'Новое Имя' })).toEqual({ name: 'Новое Имя' });
    expectValidationError(validation.updateUserSchema, {}, /хотя бы одно поле/);
    expectValidationError(validation.updateUserSchema, { email: 'bad' }, /неверный формат/);
    expectValidationError(validation.updateUserSchema, { role: 'superuser' }, /user, admin или moderator/);
  });

  test('registerSchema, loginSchema и refreshSchema', () => {
    const register = { name: 'Анна', email: 'anna@student.example', password: 'secret1' };
    expect(validation.validateJoi(validation.registerSchema, register)).toMatchObject({ ...register, group_name: '478' });
    expectValidationError(validation.registerSchema, { ...register, password: '123' }, /минимум 6/);
    expectValidationError(validation.registerSchema, { ...register, role: 'admin' }, /неизвестное поле/);
    expectValidationError(validation.loginSchema, { email: 'bad', password: 'x' }, /неверный формат/);
    expect(() => validation.validateJoi(validation.loginSchema, {})).toThrow(errors.ValidationError);
    expectValidationError(validation.refreshSchema, {}, /обязательное поле/);
    expect(validation.validateJoi(validation.refreshSchema, { refreshToken: 'abc' })).toEqual({ refreshToken: 'abc' });
  });

  test('listUsersQuerySchema: значения по умолчанию и границы', () => {
    expect(validation.validateJoi(validation.listUsersQuerySchema, {})).toEqual({ page: 1, limit: 10, sort: 'name' });
    const parsed = validation.validateJoi(validation.listUsersQuerySchema, {
      page: '2',
      limit: '5',
      group_name: '479',
      course: '2',
      age_min: '18',
      age_max: '25',
      search: 'Иван',
      sort: '-age',
    });
    expect(parsed).toEqual({
      page: 2,
      limit: 5,
      group_name: '479',
      course: 2,
      age_min: 18,
      age_max: 25,
      search: 'Иван',
      sort: '-age',
    });
    expectValidationError(validation.listUsersQuerySchema, { page: 0 }, /больше 0/);
    expectValidationError(validation.listUsersQuerySchema, { limit: 101 }, /максимум 100/);
    expectValidationError(validation.listUsersQuerySchema, { group_name: '476' }, /478–482/);
    expectValidationError(validation.listUsersQuerySchema, { sort: 'passwordHash' }, /сортировка только/);
    expectValidationError(validation.listUsersQuerySchema, { age_min: 20, age_max: 19 }, /не меньше age_min/);
    expectValidationError(validation.listUsersQuerySchema, { age_max: 101 }, /максимум 100/);
    expectValidationError(validation.listUsersQuerySchema, { unknown: 'x' }, /неизвестный параметр/);
    expectValidationError(validation.searchQuerySchema, { q: 'И' }, /минимум 2/);
    expect(validation.validateJoi(validation.searchQuerySchema, { q: 'Иван' })).toEqual({ q: 'Иван' });
  });

  test('exportQuerySchema, importUsersSchema и вложенные ошибки', () => {
    expect(validation.validateJoi(validation.exportQuerySchema, {})).toEqual({ format: 'csv' });
    expect(validation.validateJoi(validation.exportQuerySchema, { format: 'json' })).toEqual({ format: 'json' });
    expectValidationError(validation.exportQuerySchema, { format: 'xml' }, /csv или json/);
    expectValidationError(validation.exportQuerySchema, { x: 1 }, /неизвестный параметр/);
    const payload = { users: [validCreate] };
    expect(validation.validateJoi(validation.importUsersSchema, payload)).toEqual(payload);
    expectValidationError(validation.importUsersSchema, { users: [] }, /минимум 1/);
    try {
      validation.validateJoi(validation.importUsersSchema, {
        users: [{ ...validCreate, email: 'bad' }],
      });
      throw new Error('ожидалась ошибка');
    } catch (error) {
      expect(error.details[0].field).toBe('users.0.email');
    }
    const tooMany = Array.from({ length: 501 }, () => validCreate);
    expectValidationError(validation.importUsersSchema, { users: tooMany }, /максимум 500/);
    expectValidationError(validation.importUsersSchema, {}, /обязательное поле/);
  });

  test('защита от NoSQL-инъекций и утилиты ошибок', () => {
    expect(() => validation.assertNoMongoOperators({ age: { $gt: 0 } })).toThrow(errors.ValidationError);
    expect(errorMessages(() => validation.assertNoMongoOperators({ age: { $gt: 0 } }))).toMatch(/NoSQL/);
    expect(errorMessages(() => validation.assertNoMongoOperators({ 'a.b': 1 }))).toMatch(/NoSQL/);
    expect(errorMessages(() => validation.assertNoMongoOperators([{ $ne: 1 }]))).toMatch(/NoSQL/);
    expect(() => validation.assertNoMongoOperators({ date: new Date() })).not.toThrow();
    expect(() => validation.assertNoMongoOperators(null)).not.toThrow();
    expect(() => validation.ensureValid(validation.createUserSchema, { ...validCreate, $where: '1' }, 'body')).toThrow(errors.ValidationError);
    expect(errorMessages(() => validation.ensureValid(validation.createUserSchema, { ...validCreate, $where: '1' }, 'body'))).toMatch(/NoSQL/);
    expect(validation.isAppError(new errors.AppError('x', 400))).toBe(true);
    expect(validation.isAppError(new Error('x'))).toBe(false);
    expect(validation.formatJoiErrors({ details: [{ path: [], message: 'm' }] })).toEqual([{ field: 'body', message: 'm' }]);
  });
});

describe('middleware', () => {
  function makeCtx(overrides = {}) {
    const headers = {};
    return {
      method: 'GET',
      path: '/api/users',
      originalUrl: '/api/users',
      ip: '127.0.0.1',
      status: 200,
      body: undefined,
      state: {},
      headers,
      request: { body: undefined },
      set(name, value) {
        headers[name] = value;
      },
      get(name) {
        return headers[name];
      },
      ...overrides,
    };
  }

  test('rate limit: заголовки, 429 и пропуск служебных маршрутов', async () => {
    const logger = createFakeLogger();
    const middleware = createRateLimit({ windowMs: 60000, max: 2, logger });
    const next = jest.fn(async () => {});
    const first = makeCtx();
    await middleware(first, next);
    expect(first.headers['RateLimit-Limit']).toBe('2');
    expect(first.headers['RateLimit-Remaining']).toBe('1');
    const second = makeCtx();
    await middleware(second, next);
    expect(second.headers['RateLimit-Remaining']).toBe('0');
    const third = makeCtx();
    await middleware(third, next);
    expect(third.status).toBe(429);
    expect(third.body).toEqual({ error: 'Too many requests', status: 429 });
    expect(third.headers['Retry-After']).toBeDefined();
    expect(logger.warn).toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(2);
    const health = makeCtx({ path: '/health' });
    await middleware(health, next);
    expect(next).toHaveBeenCalledTimes(3);
    expect(health.headers['RateLimit-Limit']).toBeUndefined();
  });

  test('CORS: белый список и preflight', async () => {
    const middleware = createCorsMiddleware(['http://localhost:3000']);
    const next = jest.fn(async () => {});
    const allowed = makeCtx();
    allowed.headers.Origin = 'http://localhost:3000';
    await middleware(allowed, next);
    expect(allowed.headers['Access-Control-Allow-Origin']).toBe('http://localhost:3000');
    expect(allowed.headers.Vary).toBe('Origin');
    const preflight = makeCtx({ method: 'OPTIONS' });
    preflight.headers.Origin = 'http://localhost:3000';
    await middleware(preflight, next);
    expect(preflight.status).toBe(204);
    const blockedOptions = makeCtx({ method: 'OPTIONS' });
    blockedOptions.headers.Origin = 'http://evil.example';
    await middleware(blockedOptions, next);
    expect(blockedOptions.status).toBe(403);
    expect(blockedOptions.body).toEqual({ error: 'CORS origin not allowed', status: 403 });
    const blockedGet = makeCtx();
    blockedGet.headers.Origin = 'http://evil.example';
    await middleware(blockedGet, next);
    expect(blockedGet.headers['Access-Control-Allow-Origin']).toBeUndefined();
    expect(next).toHaveBeenCalledTimes(2);
    const noOriginOptions = makeCtx({ method: 'OPTIONS' });
    await middleware(noOriginOptions, next);
    expect(noOriginOptions.status).toBe(204);
  });

  test('metrics: нормализация путей и подсчёт запросов', async () => {
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('/api/users/507f1f77bcf86cd799439011')).toBe('/api/users/:id');
    expect(normalizePath('/api-docs/swagger-ui.css')).toBe('/api-docs/*');
    expect(normalizePath('/health')).toBe('/health');
    const metrics = createMetrics();
    const ctx = makeCtx({ method: 'GET', path: '/api/users/507f1f77bcf86cd799439011', status: 200 });
    await metrics.middleware()(ctx, async () => {
      ctx.status = 201;
    });
    const text = await metrics.registry.metrics();
    expect(text).toContain('http_requests_total');
    expect(text).toContain('http_request_duration_seconds');
    const counter = await metrics.httpRequestsTotal.get();
    expect(counter.values.some((item) => item.labels.path === '/api/users/:id' && item.labels.status === '201')).toBe(true);
  });

  test('error middleware нормализует ошибки и формирует тело', async () => {
    expect(normalizeError(new errors.NotFoundError('User not found'))).toBeInstanceOf(errors.NotFoundError);
    expect(normalizeError({ code: 11000 })).toBeInstanceOf(errors.ConflictError);
    expect(normalizeError({ name: 'ValidationError', details: [{ path: ['email'], message: 'bad' }] })).toBeInstanceOf(errors.ValidationError);
    expect(normalizeError({ name: 'MulterError', code: 'LIMIT_FILE_SIZE' }).message).toBe('File too large (max 2 MB)');
    expect(normalizeError({ name: 'MulterError', code: 'LIMIT_UNEXPECTED_FILE', message: 'Unexpected' }).message).toContain('Upload error');
    expect(normalizeError({ status: 400 }).message).toBe('Invalid JSON body');
    expect(normalizeError(new Error('boom')).status).toBe(500);
    const body = buildErrorBody(
      new errors.UnauthorizedError('Token expired', { code: 'TOKEN_EXPIRED', action: 'refresh', hint: 'Обновите токен', details: [] }),
    );
    expect(body).toEqual({
      error: 'Token expired',
      status: 401,
      details: [],
      code: 'TOKEN_EXPIRED',
      action: 'refresh',
      message: 'Обновите токен',
    });
    const logger = createFakeLogger();
    const middleware = createErrorMiddleware(logger);
    const ctx = makeCtx({ method: 'GET', path: '/api/x' });
    await middleware(ctx, async () => {
      throw new errors.NotFoundError('Not Found');
    });
    expect(ctx.status).toBe(404);
    expect(ctx.body).toEqual({ error: 'Not Found', status: 404 });
    expect(logger.warn).toHaveBeenCalled();
    const ctx500 = makeCtx();
    await middleware(ctx500, async () => {
      throw new Error('boom');
    });
    expect(ctx500.status).toBe(500);
    expect(ctx500.body).toEqual({ error: 'Internal server error', status: 500 });
    expect(logger.error).toHaveBeenCalled();
  });

  test('logger middleware фиксирует метод, URL, статус и длительность', async () => {
    const logger = createFakeLogger();
    const middleware = createRequestLogger(logger);
    const ctx = makeCtx({ originalUrl: '/api/users?page=1' });
    await middleware(ctx, async () => {
      ctx.status = 201;
    });
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('[HTTP] GET /api/users?page=1 -> 201'),
      expect.objectContaining({ status: 201, method: 'GET', path: '/api/users', ip: '127.0.0.1' }),
    );
  });

  test('group, db, role, auth и validation middleware', async () => {
    const ctx = makeCtx();
    await groupHeaderMiddleware('478')(ctx, async () => {});
    expect(ctx.headers['X-Group']).toBe('478');
    expect(ctx.state.group).toBe('478');

    const db = { name: 'db' };
    const client = { id: 1 };
    await dbMiddleware(db, client)(ctx, async () => {});
    expect(ctx.db).toBe(db);
    expect(ctx.mongoClient).toBe(client);
    expect(ctx.state.db).toBe(db);

    await expect(requireRole('admin')(ctx, async () => {})).rejects.toMatchObject({ status: 401 });
    ctx.state.user = { role: 'user' };
    await expect(requireRole('admin')(ctx, async () => {})).rejects.toMatchObject({ status: 403 });
    ctx.state.user = { role: 'admin' };
    const roleNext = jest.fn(async () => {});
    await requireRole('admin')(ctx, roleNext);
    expect(roleNext).toHaveBeenCalled();

    const tokens = createFakeTokenService();
    const auth = createAuthMiddleware(tokens);
    const noHeader = makeCtx();
    await expect(auth(noHeader, async () => {})).rejects.toMatchObject({ status: 401 });
    const badScheme = makeCtx();
    badScheme.headers.Authorization = 'Basic abc';
    await expect(auth(badScheme, async () => {})).rejects.toMatchObject({ status: 401 });
    const valid = makeCtx();
    valid.headers.Authorization = 'Bearer token-123';
    const authNext = jest.fn(async () => {});
    await auth(valid, authNext);
    expect(tokens.verifyAccessToken).toHaveBeenCalledWith('token-123');
    expect(valid.user).toEqual(expect.objectContaining({ userId: '507f1f77bcf86cd799439011', role: 'user' }));
    expect(authNext).toHaveBeenCalled();

    const bodyCtx = makeCtx({ request: { body: { name: 'Иван', email: 'ivan@student.example', group_name: '478' } } });
    const bodyNext = jest.fn(async () => {});
    await validateBody(validation.createUserSchema)(bodyCtx, bodyNext);
    expect(bodyCtx.state.validatedBody).toMatchObject({ name: 'Иван', group_name: '478' });
    expect(bodyNext).toHaveBeenCalled();
    const badBody = makeCtx({ request: { body: { name: 'П' } } });
    await expect(validateBody(validation.createUserSchema)(badBody, async () => {})).rejects.toMatchObject({ status: 400 });
    const queryCtx = makeCtx({ query: { page: '2', limit: '5' } });
    await validateQuery(validation.listUsersQuerySchema)(queryCtx, async () => {});
    expect(queryCtx.state.validatedQuery).toEqual({ page: 2, limit: 5, sort: 'name' });
    const queryBad = makeCtx({ query: { page: '0' } });
    await expect(validationMiddleware(validation.listUsersQuerySchema, 'query')(queryBad, async () => {})).rejects.toMatchObject({ status: 400 });
    const emptyCtx = makeCtx({ request: {} });
    await expect(validationMiddleware(validation.refreshSchema, 'body')(emptyCtx, async () => {})).rejects.toMatchObject({ status: 400 });
  });

  test('static uploads middleware: файлы, обход каталога и отсутствие файла', async () => {
    const root = path.resolve('/tmp/lab24-uploads-unit');
    const next = jest.fn(async () => {});
    const fakeFs = {
      promises: {
        stat: jest.fn(async (targetPath) => {
          if (targetPath.includes('missing')) throw new Error('ENOENT');
          if (targetPath.endsWith('folder')) return { isFile: () => false, isDirectory: () => true };
          return { isFile: () => true, size: 123 };
        }),
      },
      createReadStream: jest.fn(() => 'STREAM'),
    };
    const middleware = createUploadsMiddleware(root, { fs: fakeFs });

    const notUploads = makeCtx({ path: '/api/users' });
    await middleware(notUploads, next);
    expect(next).toHaveBeenCalledTimes(1);

    const post = makeCtx({ method: 'POST', path: '/uploads/avatars/a.png' });
    await middleware(post, next);
    expect(next).toHaveBeenCalledTimes(2);

    const invalid = makeCtx({ path: '/uploads/%E0%A4%A' });
    await middleware(invalid, next);
    expect(invalid.status).toBe(400);

    const traversal = makeCtx({ path: '/uploads/../secret.txt' });
    await middleware(traversal, next);
    expect(traversal.status).toBe(403);

    const missing = makeCtx({ path: '/uploads/avatars/missing.png' });
    await middleware(missing, next);
    expect(next).toHaveBeenCalledTimes(3);

    const folder = makeCtx({ path: '/uploads/avatars/folder' });
    await middleware(folder, next);
    expect(next).toHaveBeenCalledTimes(4);

    const png = makeCtx({ path: '/uploads/avatars/avatar.png' });
    await middleware(png, next);
    expect(png.headers['Content-Type']).toBe('image/png');
    expect(png.headers['Content-Length']).toBe('123');
    expect(png.body).toBe('STREAM');
    expect(fakeFs.createReadStream).toHaveBeenCalledWith(path.join(root, 'avatars', 'avatar.png'));

    const unknownExt = makeCtx({ path: '/uploads/avatars/data.bin' });
    await middleware(unknownExt, next);
    expect(unknownExt.headers['Content-Type']).toBe('application/octet-stream');
  });
});

describe('monitoringController', () => {
  const config = { group: '478', mongo: { database: 'lab24_478' } };
  const registry = { contentType: 'text/plain', metrics: jest.fn(async () => '# metrics') };
  const getSpec = jest.fn(() => ({ openapi: '3.0.3', paths: {} }));

  test('health и ready при доступной и недоступной БД', async () => {
    const controller = createMonitoringController({ config, registry, getSpec });
    const workingDb = { command: jest.fn(async () => ({ ok: 1 })) };
    const ctx = { db: workingDb, status: 200, body: null, headers: {}, set(name, value) { this.headers[name] = value; } };
    await controller.health(ctx);
    expect(ctx.status).toBe(200);
    expect(ctx.body).toMatchObject({ status: 'ok', db: 'connected', group: '478', database: 'lab24_478' });
    await controller.ready(ctx);
    expect(ctx.body).toEqual({ status: 'ready', db: 'connected' });

    const brokenDb = { command: jest.fn(async () => { throw new Error('down'); }) };
    const brokenCtx = { db: brokenDb, state: {}, status: 200, body: null };
    await controller.health(brokenCtx);
    expect(brokenCtx.status).toBe(503);
    expect(brokenCtx.body).toMatchObject({ status: 'degraded', db: 'disconnected' });
    await controller.ready(brokenCtx);
    expect(brokenCtx.status).toBe(503);
    expect(brokenCtx.body).toEqual({ status: 'not_ready', db: 'disconnected' });

    const noDbCtx = { state: {}, status: 200, body: null };
    await controller.health(noDbCtx);
    expect(noDbCtx.status).toBe(503);
  });

  test('metrics, docsJson, docsUi и docsAsset', async () => {
    const controller = createMonitoringController({ config, registry, getSpec });
    const ctx = { headers: {}, set(name, value) { this.headers[name] = value; }, body: null, status: 200, type: null, params: {} };
    await controller.metrics(ctx);
    expect(ctx.headers['Content-Type']).toBe('text/plain');
    expect(ctx.body).toBe('# metrics');
    controller.docsJson(ctx);
    expect(ctx.body).toEqual({ openapi: '3.0.3', paths: {} });
    controller.docsUi(ctx);
    expect(ctx.type).toBe('text/html; charset=utf-8');
    expect(ctx.body).toContain('SwaggerUIBundle');
    expect(ctx.body).toContain('/api-docs.json');
    expect(renderSwaggerHtml('Title')).toContain('<title>Title</title>');
    expect(SWAGGER_ASSETS['swagger-ui.css']).toContain('text/css');

    const cssCtx = { headers: {}, set(name, value) { this.headers[name] = value; }, status: 200, params: { asset: 'swagger-ui.css' } };
    controller.docsAsset(cssCtx);
    expect(Buffer.isBuffer(cssCtx.body)).toBe(true);
    const unknownCtx = { headers: {}, set(name, value) { this.headers[name] = value; }, status: 200, params: { asset: 'missing.css' } };
    controller.docsAsset(unknownCtx);
    expect(unknownCtx.status).toBe(404);
    expect(unknownCtx.body).toEqual({ error: 'Asset not found', status: 404 });

    const defaultSpecController = createMonitoringController({ config, registry });
    const specCtx = {};
    defaultSpecController.docsJson(specCtx);
    expect(specCtx.body.openapi).toBe('3.0.3');
  });
});

describe('websocket helpers', () => {
  test('buildChangeNotification преобразует события Change Stream', () => {
    expect(WS_GROUP).toBe('478');
    const insert = buildChangeNotification({
      operationType: 'insert',
      _id: 'change-1',
      fullDocument: { _id: 'u1', name: 'Иван', email: 'i@e.ru', passwordHash: 'secret', refreshTokens: ['x'] },
    });
    expect(insert).toMatchObject({ type: 'user.created', operation: 'insert', group: '478', changeId: 'change-1' });
    expect(insert.data).toEqual({ _id: 'u1', name: 'Иван', email: 'i@e.ru' });
    expect(insert.data.passwordHash).toBeUndefined();

    const update = buildChangeNotification({
      operationType: 'update',
      updateDescription: { updatedFields: { name: 'Новое' } },
      fullDocument: { _id: 'u1', name: 'Новое', deleted_at: null },
    });
    expect(update).toMatchObject({ type: 'user.updated', operation: 'update' });
    expect(update.data.name).toBe('Новое');

    const tokenOnly = buildChangeNotification({
      operationType: 'update',
      updateDescription: { updatedFields: { refreshTokens: [] } },
      fullDocument: { _id: 'u1' },
    });
    expect(tokenOnly).toBeNull();

    const softDelete = buildChangeNotification({
      operationType: 'update',
      updateDescription: { updatedFields: { deleted_at: new Date() } },
      fullDocument: { _id: 'u1', deleted_at: new Date() },
    });
    expect(softDelete).toMatchObject({ type: 'user.deleted', data: { _id: 'u1' } });

    const replace = buildChangeNotification({
      operationType: 'replace',
      fullDocument: { _id: 'u2', name: 'Замена', deleted_at: null },
    });
    expect(replace.type).toBe('user.updated');

    const remove = buildChangeNotification({ operationType: 'delete', documentKey: { _id: 'u3' } });
    expect(remove).toMatchObject({ type: 'user.deleted', data: { _id: 'u3' } });
    expect(buildChangeNotification(null)).toMatchObject({ type: 'user.changed', operation: 'unknown', data: null });
  });
});

describe('swagger, migrations, seed', () => {
  test('Swagger-спецификация содержит маршруты и схемы', () => {
    const spec = getSwaggerSpec();
    expect(getSwaggerSpec()).toBe(spec);
    expect(buildSwaggerSpec().openapi).toBe('3.0.3');
    expect(definition.info.title).toContain('478');
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(['/api/users', '/api/auth/login', '/api/auth/register', '/health', '/ready', '/metrics']),
    );
    expect(spec.paths['/api/users'].get).toBeDefined();
    expect(spec.paths['/api/users'].post).toBeDefined();
    expect(spec.components.schemas.User).toBeDefined();
    expect(spec.components.securitySchemes.bearerAuth).toBeDefined();
  });

  test('loadMigrations возвращает корректный список миграций', () => {
    const migrations = loadMigrations();
    expect(migrations.map((migration) => migration.id)).toEqual(['001-create-indexes']);
    expect(typeof migrations[0].up).toBe('function');
    const tempDir = path.join(require('os').tmpdir(), `lab24-migrations-test-${Date.now()}`);
    require('fs').mkdirSync(tempDir, { recursive: true });
    require('fs').writeFileSync(path.join(tempDir, 'bad.js'), 'module.exports = { id: 1 };', 'utf8');
    expect(() => loadMigrations(tempDir)).toThrow(/Некорректная миграция/);
    require('fs').rmSync(tempDir, { recursive: true, force: true });
  });

  test('buildSeedUsers формирует 100 пользователей по группам и курсам', async () => {
    const fakeBcrypt = { hash: jest.fn(async (password, rounds) => `hash:${rounds}:${password}`) };
    const users = await buildSeedUsers({ bcryptRounds: 10, bcrypt: fakeBcrypt, now: new Date('2026-01-01T00:00:00.000Z') });
    expect(users).toHaveLength(TOTAL_USERS);
    expect(users).toHaveLength(100);
    const groups = users.reduce((acc, user) => ({ ...acc, [user.group_name]: (acc[user.group_name] || 0) + 1 }), {});
    expect(groups).toEqual({ 478: 40, 479: 35, 480: 25 });
    const courses = users.reduce((acc, user) => ({ ...acc, [user.course]: (acc[user.course] || 0) + 1 }), {});
    expect(courses).toEqual({ 1: 30, 2: 35, 3: 20, 4: 15 });
    expect(new Set(users.map((user) => user.email)).size).toBe(100);
    for (const user of users) {
      expect(user.age).toBeGreaterThanOrEqual(16);
      expect(user.age).toBeLessThanOrEqual(100);
      expect(user.created_at).toBeInstanceOf(Date);
      expect(user.deleted_at).toBeNull();
      expect(Array.isArray(user.refreshTokens)).toBe(true);
    }
    expect(users[0]).toMatchObject({ email: 'admin@student.example', role: 'admin', passwordHash: 'hash:10:Admin478!' });
    expect(users[1]).toMatchObject({ email: 'moderator@student.example', role: 'moderator' });
    expect(users[2]).toMatchObject({ email: 'ivan.ivanov@student.example', role: 'user' });
    expect(DEMO_ACCOUNTS).toHaveLength(4);
    expect(fakeBcrypt.hash).toHaveBeenCalledTimes(3);
  });
});
