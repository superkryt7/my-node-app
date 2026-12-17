'use strict';

const jwt = require('jsonwebtoken');
const { createUserService, MAX_AVATAR_SIZE } = require('../../src/services/userService');
const { createAuthService } = require('../../src/services/authService');
const { createTokenService } = require('../../src/services/tokenService');
const { createNotificationService, createTransporter } = require('../../src/services/notificationService');
const { createFakeLogger, createFakeUserModel, createFakeBcrypt, createFakeNotifications, createFakeTokenService, createFakeFs, getUnitConfig, BASE_USER } = require('../helpers/fakes');

function setupUserService(overrides = {}) {
  const config = overrides.config || getUnitConfig({ bcryptRounds: 4, uploadsDir: '/tmp/lab24-unit-uploads' });
  const User = overrides.User || createFakeUserModel();
  const notification = overrides.notification || createFakeNotifications();
  const bcrypt = overrides.bcrypt || createFakeBcrypt();
  const logger = overrides.logger || createFakeLogger();
  const fs = overrides.fs || createFakeFs();
  const service = createUserService({ config, User, notification, bcrypt, logger, fs, uploadsDir: config.uploadsDir });
  return { service, config, User, notification, bcrypt, logger, fs };
}

describe('userService (unit)', () => {
  test('buildFilter и buildSort формируют запросы MongoDB', () => {
    const { service } = setupUserService();
    expect(
      service.buildFilter({ group_name: '478', course: 2, age_min: 18, age_max: 30, search: 'Иван' }),
    ).toEqual({
      group_name: '478',
      course: 2,
      age: { $gte: 18, $lte: 30 },
      $text: { $search: 'Иван' },
    });
    expect(service.buildFilter({ age_max: 20 })).toEqual({ age: { $lte: 20 } });
    expect(service.buildFilter({ age_min: 18 })).toEqual({ age: { $gte: 18 } });
    expect(service.buildFilter({})).toEqual({});
    expect(service.buildSort()).toEqual({ name: 1, _id: 1 });
    expect(service.buildSort('age')).toEqual({ age: 1, _id: 1 });
    expect(service.buildSort('-age')).toEqual({ age: -1, _id: 1 });
  });

  test('checkEmailUniqueness: нормализует email, находит дубликат и игнорирует собственный id', async () => {
    const { service, User, logger } = setupUserService();
    User.findByEmail.mockResolvedValueOnce({ _id: 'other-id', email: 'ivan@student.example' });
    await expect(service.checkEmailUniqueness(' IVAN@Student.Example ')).rejects.toMatchObject({
      status: 409,
      message: 'Email already exists',
    });
    expect(User.findByEmail).toHaveBeenCalledWith('ivan@student.example');
    expect(logger.warn).toHaveBeenCalled();

    User.findByEmail.mockResolvedValueOnce({ _id: BASE_USER._id, email: BASE_USER.email });
    await expect(service.checkEmailUniqueness(BASE_USER.email, BASE_USER._id)).resolves.toBe(true);
    User.findByEmail.mockResolvedValueOnce(null);
    await expect(service.checkEmailUniqueness('free@student.example')).resolves.toBe(true);
  });

  test('createUser: хеширует пароль, назначает роль и отправляет уведомления', async () => {
    const { service, User, bcrypt, notification, logger } = setupUserService();
    User.create.mockImplementationOnce(async (data) => ({ ...BASE_USER, ...data }));
    const result = await service.createUser(
      {
        name: 'Новый',
        email: ' NEW@Student.Example ',
        group_name: '478',
        age: 20,
        course: 2,
        password: 'secret123',
        role: 'admin',
      },
      { userId: 'admin-1', role: 'admin' },
    );
    expect(User.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@student.example',
        passwordHash: 'hash:4:secret123',
        role: 'admin',
      }),
    );
    expect(bcrypt.hash).toHaveBeenCalledWith('secret123', 4);
    expect(notification.sendEmail).toHaveBeenCalledWith('new@student.example', 'Создан профиль пользователя');
    expect(notification.notify).toHaveBeenCalledWith('user.created', expect.objectContaining({ email: 'new@student.example' }));
    expect(result.passwordHash).toBeUndefined();
    expect(logger.info).toHaveBeenCalled();

    await expect(
      service.createUser(
        { name: 'Роль', email: 'role@student.example', group_name: '478', role: 'admin' },
        { userId: 'u1', role: 'user' },
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  test('createUser: роль user без пароля, конфликт email и duplicate key', async () => {
    const { service, User, notification } = setupUserService();
    User.create.mockImplementationOnce(async (data) => ({ ...BASE_USER, ...data }));
    const createdWithoutPassword = await service.createUser({
      name: 'Без Пароля',
      email: 'nopass@student.example',
      group_name: '478',
      role: 'user',
    });
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({ passwordHash: null, role: 'user' }));
    expect(createdWithoutPassword.passwordHash).toBeUndefined();

    User.findByEmail.mockResolvedValueOnce({ _id: 'existing', email: 'dup@student.example' });
    await expect(service.createUser({ name: 'Дубль', email: 'dup@student.example', group_name: '478' })).rejects.toMatchObject({
      status: 409,
    });
    expect(notification.sendEmail).not.toHaveBeenCalledWith('dup@student.example', expect.anything());

    User.create.mockRejectedValueOnce({ code: 11000 });
    await expect(service.createUser({ name: 'Гонка', email: 'race@student.example', group_name: '478' })).rejects.toMatchObject({
      status: 409,
    });

    User.create.mockRejectedValueOnce(new Error('disk full'));
    await expect(service.createUser({ name: 'Ошибка', email: 'err@student.example', group_name: '478' })).rejects.toThrow(
      'disk full',
    );
  });

  test('listUsers и listAllForAdmin: пагинация и пустой результат', async () => {
    const { service, User } = setupUserService();
    User.findAll.mockResolvedValueOnce([BASE_USER]);
    User.count.mockResolvedValueOnce(25);
    const list = await service.listUsers({ page: 2, limit: 10, group_name: '478', sort: '-age' });
    expect(list.pagination).toEqual({ total: 25, page: 2, limit: 10, pages: 3 });
    expect(list.data).toHaveLength(1);
    expect(list.data[0].passwordHash).toBeUndefined();
    expect(User.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: { group_name: '478' },
        sort: { age: -1, _id: 1 },
        skip: 10,
        limit: 10,
      }),
    );

    User.findAll.mockResolvedValueOnce([]);
    User.count.mockResolvedValueOnce(0);
    const empty = await service.listUsers({});
    expect(empty.pagination).toEqual({ total: 0, page: 1, limit: 10, pages: 0 });

    User.findAll.mockResolvedValueOnce([]);
    User.count.mockResolvedValueOnce(0);
    await service.listAllForAdmin({ limit: 100, sort: 'name' });
  });

  test('getUserById и searchUsers работают с публичными полями и score', async () => {
    const { service, User } = setupUserService();
    await expect(service.getUserById('507f1f77bcf86cd799439011')).resolves.toMatchObject({ _id: BASE_USER._id });
    User.findById.mockResolvedValueOnce(null);
    await expect(service.getUserById('missing')).rejects.toMatchObject({ status: 404 });

    User.search.mockResolvedValueOnce([{ ...BASE_USER, score: 1.5 }, { ...BASE_USER, _id: 'other' }]);
    const result = await service.searchUsers('Иван');
    expect(result.found).toBe(2);
    expect(result.data[0].score).toBe(1.5);
    expect(result.data[1].score).toBeUndefined();
  });

  test('updateUser: права, email, роль, пароль и ошибки модели', async () => {
    {
      const { service, User } = setupUserService();
      User.findById.mockResolvedValueOnce(null);
      await expect(service.updateUser('missing', {}, { userId: 'a', role: 'admin' })).rejects.toMatchObject({ status: 404 });
    }
    {
      const { service } = setupUserService();
      await expect(service.updateUser(BASE_USER._id, {}, { userId: 'other', role: 'user' })).rejects.toMatchObject({
        status: 403,
      });
      await expect(service.updateUser(BASE_USER._id, {}, null)).rejects.toMatchObject({ status: 401 });
    }
    {
      const { service, User, bcrypt, notification } = setupUserService();
      User.findByEmail.mockResolvedValueOnce({ _id: 'other', email: 'busy@student.example' });
      await expect(
        service.updateUser(BASE_USER._id, { email: 'busy@student.example' }, { userId: BASE_USER._id, role: 'user' }),
      ).rejects.toMatchObject({ status: 409 });
      expect(bcrypt.hash).not.toHaveBeenCalled();

      User.update.mockImplementationOnce(async (id, update) => ({ ...BASE_USER, ...update }));
      const updated = await service.updateUser(
        BASE_USER._id,
        {
          name: 'Новое Имя',
          email: 'new@student.example',
          group_name: '479',
          age: 25,
          course: 3,
          password: 'newpass1',
          role: 'moderator',
        },
        { userId: 'admin-1', role: 'admin' },
      );
      expect(User.update).toHaveBeenCalledWith(
        BASE_USER._id,
        expect.objectContaining({
          name: 'Новое Имя',
          email: 'new@student.example',
          group_name: '479',
          age: 25,
          course: 3,
          role: 'moderator',
          passwordHash: 'hash:4:newpass1',
        }),
      );
      expect(bcrypt.hash).toHaveBeenCalledWith('newpass1', 4);
      expect(updated.passwordHash).toBeUndefined();
      expect(notification.sendEmail).toHaveBeenCalledWith('new@student.example', 'Профиль обновлён');

      await expect(
        service.updateUser(BASE_USER._id, { role: 'admin' }, { userId: BASE_USER._id, role: 'user' }),
      ).rejects.toMatchObject({ status: 403 });
    }
    {
      const { service, User } = setupUserService();
      User.update.mockRejectedValueOnce({ code: 11000 });
      await expect(
        service.updateUser(BASE_USER._id, { name: 'Гонка' }, { userId: BASE_USER._id, role: 'user' }),
      ).rejects.toMatchObject({ status: 409 });
      User.update.mockResolvedValueOnce(null);
      await expect(
        service.updateUser(BASE_USER._id, { name: 'Исчез' }, { userId: BASE_USER._id, role: 'user' }),
      ).rejects.toMatchObject({ status: 404 });
    }
  });

  test('deleteUser: проверки прав, soft delete и уведомление', async () => {
    {
      const { service, User } = setupUserService();
      User.findById.mockResolvedValueOnce(null);
      await expect(service.deleteUser('missing', { userId: 'a', role: 'admin' })).rejects.toMatchObject({ status: 404 });
    }
    {
      const { service } = setupUserService();
      await expect(service.deleteUser(BASE_USER._id, { userId: 'other', role: 'user' })).rejects.toMatchObject({
        status: 403,
      });
    }
    {
      const { service, User, notification } = setupUserService();
      const deletedAt = new Date('2026-01-02T00:00:00.000Z');
      User.delete.mockResolvedValueOnce({ ...BASE_USER, deleted_at: deletedAt });
      const result = await service.deleteUser(BASE_USER._id, { userId: BASE_USER._id, role: 'user' });
      expect(User.delete).toHaveBeenCalledWith(BASE_USER._id, { deletedBy: BASE_USER._id });
      expect(result).toEqual({ _id: BASE_USER._id, email: BASE_USER.email, deleted_at: deletedAt });
      expect(notification.notify).toHaveBeenCalledWith('user.deleted', { _id: BASE_USER._id, email: BASE_USER.email });

      User.delete.mockResolvedValueOnce(null);
      await expect(service.deleteUser(BASE_USER._id, { userId: 'a', role: 'admin' })).rejects.toMatchObject({ status: 404 });
    }
  });

  test('getStats, exportUsers, importUsers', async () => {
    const { service, User, notification } = setupUserService();
    User.getStats.mockResolvedValueOnce({ total: 1, averageAge: 20, byGroup: { 478: 1 }, byCourse: { 2: 1 } });
    await expect(service.getStats()).resolves.toMatchObject({ total: 1 });

    User.findAll.mockResolvedValue([BASE_USER]);
    const csv = await service.exportUsers();
    expect(csv.format).toBe('csv');
    expect(csv.count).toBe(1);
    expect(csv.csv).toContain('_id,name,email,group_name,age,course,role,created_at');
    expect(csv.csv).toContain(BASE_USER.email);
    const json = await service.exportUsers('json');
    expect(json).toMatchObject({ format: 'json', count: 1 });
    expect(json.data[0].passwordHash).toBeUndefined();

    await expect(service.importUsers('bad', null)).rejects.toMatchObject({ status: 400 });

    User.findByEmail.mockResolvedValueOnce(null);
    User.findByEmail.mockResolvedValueOnce({ _id: 'dup', email: 'dup@student.example' });
    User.create.mockImplementationOnce(async (data) => ({ ...BASE_USER, ...data }));
    const summary = await service.importUsers(
      [
        { name: 'Первый', email: 'first@student.example', group_name: '478' },
        { name: 'Второй', email: 'dup@student.example', group_name: '478' },
      ],
      { userId: 'admin-1', role: 'admin' },
    );
    expect(summary).toEqual({
      total: 2,
      imported: 1,
      skipped: 1,
      errors: [{ index: 1, email: 'dup@student.example', reason: 'Email already exists' }],
    });
    expect(notification.notify).toHaveBeenCalledWith('user.created', expect.any(Object));

    User.findByEmail.mockResolvedValueOnce(null);
    User.create.mockRejectedValueOnce(new Error('unexpected'));
    await expect(
      service.importUsers([{ name: 'Ошибка', email: 'fail@student.example', group_name: '478' }], null),
    ).rejects.toThrow('unexpected');
  });

  test('setAvatar: валидация файла, права и сохранение с удалением старого файла', async () => {
    const pngFile = { buffer: Buffer.from('png'), size: 3, mimetype: 'image/png' };
    {
      const { service, User } = setupUserService();
      User.findById.mockResolvedValueOnce(null);
      await expect(service.setAvatar('missing', pngFile, { userId: 'a', role: 'admin' })).rejects.toMatchObject({ status: 404 });
    }
    {
      const { service } = setupUserService();
      await expect(service.setAvatar(BASE_USER._id, pngFile, { userId: 'other', role: 'user' })).rejects.toMatchObject({
        status: 403,
      });
      await expect(service.setAvatar(BASE_USER._id, null, { userId: BASE_USER._id, role: 'user' })).rejects.toMatchObject({
        status: 400,
        message: 'Avatar file is required',
      });
      await expect(
        service.setAvatar(BASE_USER._id, { ...pngFile, size: MAX_AVATAR_SIZE + 1 }, { userId: BASE_USER._id, role: 'user' }),
      ).rejects.toMatchObject({ status: 400, message: 'File too large (max 2 MB)' });
      await expect(
        service.setAvatar(
          BASE_USER._id,
          { buffer: Buffer.from('gif'), size: 3, mimetype: 'image/gif' },
          { userId: BASE_USER._id, role: 'user' },
        ),
      ).rejects.toMatchObject({ status: 400, message: 'Only JPEG, PNG and WebP images are allowed' });
    }
    {
      const { service, User, fs, notification } = setupUserService();
      User.findById.mockResolvedValueOnce({ ...BASE_USER, avatar: '/uploads/avatars/old.png' });
      User.update.mockImplementationOnce(async (id, update) => ({ ...BASE_USER, ...update }));
      const updated = await service.setAvatar(BASE_USER._id, pngFile, { userId: BASE_USER._id, role: 'user' });
      expect(updated.avatar).toMatch(/^\/uploads\/avatars\/.+\.png$/);
      expect(fs.promises.mkdir).toHaveBeenCalledWith(expect.stringMatching(/avatars$/), { recursive: true });
      expect(fs.promises.writeFile).toHaveBeenCalledWith(
        expect.stringMatching(/old\.png$|\.png$/),
        pngFile.buffer,
      );
      expect(fs.promises.unlink).toHaveBeenCalledWith(expect.stringContaining('old.png'));
      expect(notification.notify).toHaveBeenCalledWith('user.updated', expect.objectContaining({ avatar: updated.avatar }));

      User.findById.mockResolvedValueOnce({ ...BASE_USER });
      User.update.mockResolvedValueOnce(null);
      await expect(service.setAvatar(BASE_USER._id, pngFile, { userId: BASE_USER._id, role: 'user' })).rejects.toMatchObject({
        status: 404,
      });
    }
  });
});

describe('authService (unit)', () => {
  function setup(overrides = {}) {
    const config = getUnitConfig({ bcryptRounds: 4 });
    const User = overrides.User || createFakeUserModel();
    const LoginAttempt = overrides.LoginAttempt || { record: jest.fn(async (data) => data), listRecent: jest.fn(async () => []) };
    const tokenService = overrides.tokenService || createFakeTokenService();
    const notification = overrides.notification || createFakeNotifications();
    const bcrypt = overrides.bcrypt || createFakeBcrypt();
    const logger = overrides.logger || createFakeLogger();
    const authLogger = overrides.authLogger || createFakeLogger();
    const service = createAuthService({ config, User, LoginAttempt, tokenService, notification, bcrypt, logger, authLogger });
    return { service, config, User, LoginAttempt, tokenService, notification, bcrypt, logger, authLogger };
  }

  test('register: хеширование пароля, токены и конфликт email', async () => {
    const { service, User, bcrypt, tokenService, notification, LoginAttempt } = setup();
    User.create.mockImplementationOnce(async (data) => ({ ...BASE_USER, ...data }));
    const result = await service.register({
      name: 'Анна',
      email: ' ANNA@Student.Example ',
      password: 'secret123',
      group_name: '479',
    });
    expect(bcrypt.hash).toHaveBeenCalledWith('secret123', 4);
    expect(User.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'anna@student.example',
        passwordHash: 'hash:4:secret123',
        role: 'user',
        group_name: '479',
      }),
    );
    expect(tokenService.issueTokenPair).toHaveBeenCalled();
    expect(notification.sendEmail).toHaveBeenCalledWith('anna@student.example', expect.stringContaining('478'));
    expect(result).toMatchObject({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 });
    expect(result.user.passwordHash).toBeUndefined();
    expect(LoginAttempt.record).not.toHaveBeenCalled();

    User.findByEmail.mockResolvedValueOnce({ _id: 'existing', email: 'dup@student.example' });
    await expect(
      service.register({ name: 'Дубль', email: 'dup@student.example', password: 'secret123' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  test('login: неизвестный пользователь, неверный пароль и успешный вход с журналом попыток', async () => {
    {
      const { service, User, LoginAttempt } = setup();
      User.findByEmail.mockResolvedValueOnce(null);
      await expect(service.login({ email: 'none@student.example', password: 'x', ip: '127.0.0.1' })).rejects.toMatchObject({
        status: 401,
        message: 'Invalid credentials',
      });
      expect(LoginAttempt.record).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'none@student.example', success: false, reason: 'user_not_found' }),
      );
    }
    {
      const { service, User, LoginAttempt } = setup();
      User.findByEmail.mockResolvedValueOnce({ ...BASE_USER, passwordHash: 'hash:10:secret123' });
      await expect(
        service.login({ email: BASE_USER.email, password: 'WrongPass1', ip: '127.0.0.1' }),
      ).rejects.toMatchObject({ status: 401 });
      expect(LoginAttempt.record).toHaveBeenCalledWith(
        expect.objectContaining({ success: false, reason: 'wrong_password' }),
      );
    }
    {
      const { service, User, LoginAttempt, authLogger } = setup();
      const userWithHash = { ...BASE_USER, passwordHash: 'hash:10:secret123' };
      User.findByEmail.mockResolvedValueOnce(userWithHash);
      const result = await service.login({
        email: ' IVAN@student.example ',
        password: 'secret123',
        ip: '127.0.0.1',
        userAgent: 'jest',
      });
      expect(result.user.passwordHash).toBeUndefined();
      expect(result.accessToken).toBe('access-token');
      expect(LoginAttempt.record).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, reason: 'ok', ip: '127.0.0.1', userAgent: 'jest' }),
      );
      expect(authLogger.info).toHaveBeenCalledWith('[AUTH] login_attempt', expect.objectContaining({ success: true }));
    }
  });

  test('recordLoginAttempt не падает при ошибке записи в БД', async () => {
    const LoginAttempt = {
      record: jest.fn(async () => {
        throw new Error('mongo down');
      }),
      listRecent: jest.fn(async () => []),
    };
    const { service, logger } = setup({ LoginAttempt });
    const attempt = await service.recordLoginAttempt({ email: 'a@b.c', success: true, ip: '1.1.1.1' });
    expect(attempt).toMatchObject({ email: 'a@b.c', success: true, reason: 'ok' });
    expect(logger.error).toHaveBeenCalledWith('[AUTH] Не удалось сохранить попытку входа в БД', { error: 'mongo down' });
  });

  test('refresh: проверка пользователя и сохранённого jti, ротация токена', async () => {
    {
      const { service, User } = setup();
      User.findById.mockResolvedValueOnce(null);
      await expect(service.refresh('refresh-token')).rejects.toMatchObject({ status: 401, message: 'Invalid refresh token' });
    }
    {
      const { service, User } = setup();
      User.hasRefreshToken.mockResolvedValueOnce(false);
      await expect(service.refresh('refresh-token')).rejects.toMatchObject({ status: 401, message: 'Invalid refresh token' });
    }
    {
      const { service, User, tokenService } = setup();
      const result = await service.refresh('refresh-token');
      expect(User.hasRefreshToken).toHaveBeenCalledWith(BASE_USER._id, 'jti-1');
      expect(User.removeRefreshToken).toHaveBeenCalledWith(BASE_USER._id, 'jti-1');
      expect(tokenService.issueTokenPair).toHaveBeenCalled();
      expect(result).toMatchObject({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 });
    }
  });

  test('logout: действующий, просроченный и невалидный refresh-токен', async () => {
    {
      const { service, User } = setup();
      await expect(service.logout('refresh-token')).resolves.toEqual({ message: 'Logged out' });
      expect(User.removeRefreshToken).toHaveBeenCalledWith(BASE_USER._id, 'jti-1');
    }
    {
      const tokenService = createFakeTokenService();
      tokenService.verifyRefreshToken.mockImplementation(() => {
        const error = new Error('Refresh token expired');
        error.code = 'TOKEN_EXPIRED';
        throw error;
      });
      tokenService.decodeToken.mockReturnValue({
        userId: BASE_USER._id,
        email: BASE_USER.email,
        jti: 'jti-expired',
      });
      const { service, User } = setup({ tokenService });
      await expect(service.logout('expired-token')).resolves.toEqual({ message: 'Logged out' });
      expect(User.removeRefreshToken).toHaveBeenCalledWith(BASE_USER._id, 'jti-expired');
    }
    {
      const tokenService = createFakeTokenService();
      tokenService.verifyRefreshToken.mockImplementation(() => {
        throw new Error('Unauthorized');
      });
      const { service, User } = setup({ tokenService });
      await expect(service.logout('bad-token')).resolves.toEqual({ message: 'Logged out' });
      expect(tokenService.decodeToken).not.toHaveBeenCalled();
      expect(User.removeRefreshToken).not.toHaveBeenCalled();
    }
  });

  test('getLoginAttempts: числовой лимит и значение по умолчанию', async () => {
    const LoginAttempt = { record: jest.fn(), listRecent: jest.fn(async () => [{ email: 'a@b.c' }]) };
    const { service } = setup({ LoginAttempt });
    await expect(service.getLoginAttempts('5')).resolves.toEqual([{ email: 'a@b.c' }]);
    expect(LoginAttempt.listRecent).toHaveBeenCalledWith(5);
    await service.getLoginAttempts('not-a-number');
    expect(LoginAttempt.listRecent).toHaveBeenLastCalledWith(20);
  });
});

describe('tokenService (unit)', () => {
  function setup(overrides = {}) {
    const config = getUnitConfig({
      jwt: {
        accessSecret: 'unit-access-secret',
        refreshSecret: 'unit-refresh-secret',
        accessTtlSeconds: 900,
        refreshTtlSeconds: 604800,
      },
    });
    const User = createFakeUserModel();
    const logger = createFakeLogger();
    const service = createTokenService({ config, User, logger });
    return { service, config, User, logger, ...overrides };
  }

  test('issueTokenPair: подписывает HS256 access/refresh и сохраняет refresh jti', async () => {
    const { service, User } = setup();
    const pair = await service.issueTokenPair({
      _id: BASE_USER._id,
      email: BASE_USER.email,
      role: 'admin',
    });
    expect(pair.expiresIn).toBe(900);
    expect(pair.refreshExpiresIn).toBe(604800);
    expect(User.addRefreshToken).toHaveBeenCalledWith(
      BASE_USER._id,
      expect.objectContaining({ jti: pair.jti, created_at: expect.any(Date), expires_at: expect.any(Date) }),
    );
    const access = service.verifyAccessToken(pair.accessToken);
    expect(access).toMatchObject({ userId: BASE_USER._id, email: BASE_USER.email, role: 'admin', type: 'access' });
    const refresh = service.verifyRefreshToken(pair.refreshToken);
    expect(refresh).toMatchObject({ userId: BASE_USER._id, type: 'refresh', jti: pair.jti });
    expect(service.decodeToken(pair.accessToken).email).toBe(BASE_USER.email);
  });

  test('verify: пустой, мусорный и неверный тип токена', () => {
    const { service } = setup();
    expect(() => service.verifyAccessToken('')).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => service.verifyAccessToken(null)).toThrow('Unauthorized');
    expect(() => service.verifyAccessToken('not-a-token')).toThrow('Unauthorized');
    const refreshForAccess = service.signRefreshToken({ userId: BASE_USER._id, email: BASE_USER.email, role: 'user' }).token;
    expect(() => service.verifyAccessToken(refreshForAccess)).toThrow('Unauthorized');
    const accessForRefresh = service.signAccessToken({ userId: BASE_USER._id, email: BASE_USER.email, role: 'user' });
    expect(() => service.verifyRefreshToken(accessForRefresh)).toThrow('Unauthorized');
  });

  test('verify: просроченный access и refresh дают TOKEN_EXPIRED с действием', () => {
    const { service } = setup();
    const expiredAccess = jwt.sign(
      { userId: BASE_USER._id, email: BASE_USER.email, role: 'user', type: 'access' },
      'unit-access-secret',
      { algorithm: 'HS256', expiresIn: -10 },
    );
    try {
      service.verifyAccessToken(expiredAccess);
      throw new Error('ожидалась ошибка');
    } catch (error) {
      expect(error).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED', action: 'refresh' });
      expect(error.message).toBe('Token expired');
    }
    const expiredRefresh = jwt.sign(
      { userId: BASE_USER._id, email: BASE_USER.email, role: 'user', type: 'refresh', jti: 'x' },
      'unit-refresh-secret',
      { algorithm: 'HS256', expiresIn: -10 },
    );
    try {
      service.verifyRefreshToken(expiredRefresh);
      throw new Error('ожидалась ошибка');
    } catch (error) {
      expect(error).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED', action: 'login' });
      expect(error.message).toBe('Refresh token expired');
    }
  });
});

describe('notificationService (unit)', () => {
  test('createTransporter: SMTP при заданном host и jsonTransport иначе', () => {
    const nodemailerLib = { createTransport: jest.fn((options) => ({ options })) };
    const smtpTransport = createTransporter(
      { smtp: { host: 'smtp.example', port: 2525, secure: true, user: 'u', password: 'p' } },
      nodemailerLib,
    );
    expect(smtpTransport.options).toEqual({
      host: 'smtp.example',
      port: 2525,
      secure: true,
      auth: { user: 'u', pass: 'p' },
    });
    const jsonTransport = createTransporter({ smtp: { host: '' } }, nodemailerLib);
    expect(jsonTransport.options).toEqual({ jsonTransport: true });
    const noAuth = createTransporter({ smtp: { host: 'h', port: 25, secure: false } }, nodemailerLib);
    expect(noAuth.options.auth).toBeUndefined();
  });

  test('sendEmail: успешная отправка и обработка ошибки транспорта', async () => {
    const logger = createFakeLogger();
    const transporter = { sendMail: jest.fn(async () => ({ messageId: 'msg-1' })) };
    const service = createNotificationService({
      config: { smtp: { host: '', from: 'from@student.example' } },
      transporter,
      logger,
      transportName: 'test',
    });
    const sent = await service.sendEmail('to@student.example', 'Тема', 'Текст');
    expect(sent).toMatchObject({
      to: 'to@student.example',
      subject: 'Тема',
      messageId: 'msg-1',
      transport: 'test',
      delivered: true,
    });
    expect(logger.info).toHaveBeenCalled();

    transporter.sendMail.mockRejectedValueOnce(new Error('smtp down'));
    const failed = await service.sendEmail('to@student.example', 'Тема');
    expect(failed).toMatchObject({ delivered: false, error: 'smtp down', messageId: null });
    expect(logger.error).toHaveBeenCalled();
  });

  test('notify/onNotification: шина событий и отписка', () => {
    const service = createNotificationService({
      config: { smtp: { host: '' } },
      transporter: { sendMail: jest.fn() },
      logger: createFakeLogger(),
    });
    const handler = jest.fn();
    const unsubscribe = service.onNotification(handler);
    const event = service.notify('user.created', { _id: 'u1' });
    expect(event).toMatchObject({ type: 'user.created', data: { _id: 'u1' } });
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'user.created' }));
    unsubscribe();
    service.notify('user.updated', { _id: 'u1' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(service.transporter).toBeDefined();
  });
});
