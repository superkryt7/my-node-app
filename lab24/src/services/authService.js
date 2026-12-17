'use strict';

const bcrypt = require('bcryptjs');
const { getConfig } = require('../config');
const User = require('../models/user');
const LoginAttempt = require('../models/login-attempt');
const { tokenService: defaultTokenService } = require('./tokenService');
const notificationService = require('./notificationService');
const { logger, authLogger } = require('../utils/logger');
const { toPublicUser, normalizeEmail } = require('../utils/serializers');
const { ConflictError, UnauthorizedError } = require('../utils/errors');

function createAuthService(options = {}) {
  const config = options.config || getConfig();
  const userModel = options.User || User;
  const loginAttemptModel = options.LoginAttempt || LoginAttempt;
  const tokens = options.tokenService || defaultTokenService;
  const notifications = options.notification || notificationService;
  const bcryptLib = options.bcrypt || bcrypt;
  const appLogger = options.logger || logger;
  const securityLogger = options.authLogger || authLogger;

  async function recordLoginAttempt(data) {
    const attempt = {
      email: normalizeEmail(data.email),
      ip: data.ip || null,
      userAgent: data.userAgent || null,
      success: Boolean(data.success),
      reason: data.reason || (data.success ? 'ok' : 'failed'),
    };
    try {
      if (loginAttemptModel && typeof loginAttemptModel.record === 'function') {
        await loginAttemptModel.record(attempt);
      }
    } catch (error) {
      appLogger.error('[AUTH] Не удалось сохранить попытку входа в БД', { error: error.message });
    }
    appLogger.info(
      `[AUTH] ${attempt.success ? 'Успешный вход' : 'Неудачная попытка входа'}: ${attempt.email} (ip=${attempt.ip || '-'}) — ${attempt.reason}`,
    );
    if (securityLogger && typeof securityLogger.info === 'function') {
      securityLogger.info('[AUTH] login_attempt', attempt);
    }
    return attempt;
  }

  async function register(data) {
    const email = normalizeEmail(data.email);
    appLogger.info(`[SERVICE] Регистрация пользователя: ${email}`);
    const existing = await userModel.findByEmail(email);
    if (existing) {
      appLogger.warn(`[SERVICE] Email уже существует: ${email}`);
      throw new ConflictError('Email already exists');
    }
    const passwordHash = await bcryptLib.hash(data.password, config.bcryptRounds);
    appLogger.info(`[SERVICE] Пароль захеширован bcrypt (${config.bcryptRounds} раундов)`);
    const created = await userModel.create({
      name: data.name,
      email,
      group_name: data.group_name || '478',
      age: data.age,
      course: data.course,
      role: 'user',
      passwordHash,
    });
    const pair = await tokens.issueTokenPair(created);
    await notifications.sendEmail(email, 'Добро пожаловать в REST API (группа 478)');
    notifications.notify('user.created', toPublicUser(created));
    appLogger.info(`[SERVICE] Пользователь зарегистрирован: ${email} (${created._id})`);
    return {
      user: toPublicUser(created),
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresIn: pair.expiresIn,
    };
  }

  async function login(data) {
    const email = normalizeEmail(data.email);
    appLogger.info(`[SERVICE] Проверка учётных данных: ${email}`);
    const user = await userModel.findByEmail(email, { withSecrets: true });
    if (!user || !user.passwordHash) {
      await recordLoginAttempt({
        email,
        ip: data.ip,
        userAgent: data.userAgent,
        success: false,
        reason: 'user_not_found',
      });
      throw new UnauthorizedError('Invalid credentials');
    }
    const matches = await bcryptLib.compare(data.password, user.passwordHash);
    if (!matches) {
      await recordLoginAttempt({
        email,
        ip: data.ip,
        userAgent: data.userAgent,
        success: false,
        reason: 'wrong_password',
      });
      throw new UnauthorizedError('Invalid credentials');
    }
    const pair = await tokens.issueTokenPair(user);
    await recordLoginAttempt({
      email,
      ip: data.ip,
      userAgent: data.userAgent,
      success: true,
      reason: 'ok',
    });
    appLogger.info(`[SERVICE] Вход выполнен: ${email}`);
    return {
      user: toPublicUser(user),
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresIn: pair.expiresIn,
    };
  }

  async function refresh(refreshToken) {
    const payload = tokens.verifyRefreshToken(refreshToken);
    const user = await userModel.findById(payload.userId);
    if (!user) throw new UnauthorizedError('Invalid refresh token');
    const stored = await userModel.hasRefreshToken(payload.userId, payload.jti);
    if (!stored) throw new UnauthorizedError('Invalid refresh token');
    await userModel.removeRefreshToken(payload.userId, payload.jti);
    const pair = await tokens.issueTokenPair(user);
    appLogger.info(`[SERVICE] Токены обновлены: ${user.email}`);
    return {
      user: toPublicUser(user),
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresIn: pair.expiresIn,
    };
  }

  async function logout(refreshToken) {
    let payload = null;
    try {
      payload = tokens.verifyRefreshToken(refreshToken);
    } catch (error) {
      if (error.code === 'TOKEN_EXPIRED') {
        payload = tokens.decodeToken(refreshToken);
      }
    }
    if (payload && payload.jti && payload.userId) {
      await userModel.removeRefreshToken(payload.userId, payload.jti);
      appLogger.info(`[SERVICE] Выход выполнен: ${payload.email || payload.userId}`);
    } else {
      appLogger.info('[SERVICE] Выход выполнен без активного refresh-токена');
    }
    return { message: 'Logged out' };
  }

  async function getLoginAttempts(limit = 20) {
    const safeLimit = Number.isInteger(Number(limit)) ? Number(limit) : 20;
    return loginAttemptModel.listRecent(safeLimit);
  }

  return {
    register,
    login,
    refresh,
    logout,
    recordLoginAttempt,
    getLoginAttempts,
  };
}

const authService = createAuthService();

module.exports = {
  createAuthService,
  authService,
  ...authService,
};
