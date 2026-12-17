'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getConfig } = require('../config');
const User = require('../models/user');
const { logger } = require('../utils/logger');
const { UnauthorizedError } = require('../utils/errors');

function createTokenService(options = {}) {
  const config = options.config || getConfig();
  const userModel = options.User || User;
  const targetLogger = options.logger || logger;

  function signAccessToken(payload) {
    return jwt.sign(
      { ...payload, type: 'access' },
      config.jwt.accessSecret,
      { algorithm: 'HS256', expiresIn: config.jwt.accessTtlSeconds },
    );
  }

  function signRefreshToken(payload, jti) {
    const tokenId = jti || crypto.randomUUID();
    const token = jwt.sign(
      { ...payload, type: 'refresh', jti: tokenId },
      config.jwt.refreshSecret,
      { algorithm: 'HS256', expiresIn: config.jwt.refreshTtlSeconds },
    );
    return { token, jti: tokenId };
  }

  async function issueTokenPair(user) {
    const basePayload = {
      userId: String(user._id),
      email: user.email,
      role: user.role || 'user',
    };
    const accessToken = signAccessToken(basePayload);
    const { token: refreshToken, jti } = signRefreshToken(basePayload);
    if (userModel && typeof userModel.addRefreshToken === 'function') {
      await userModel.addRefreshToken(user._id, {
        jti,
        created_at: new Date(),
        expires_at: new Date(Date.now() + config.jwt.refreshTtlSeconds * 1000),
      });
    }
    targetLogger.info('[SERVICE] Выданы JWT-токены', { userId: basePayload.userId, role: basePayload.role });
    return {
      accessToken,
      refreshToken,
      expiresIn: config.jwt.accessTtlSeconds,
      refreshExpiresIn: config.jwt.refreshTtlSeconds,
      jti,
    };
  }

  function verifyToken(token, secret, expectedType) {
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedError('Unauthorized');
    }
    let payload;
    try {
      payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        const isAccess = expectedType === 'access';
        throw new UnauthorizedError(isAccess ? 'Token expired' : 'Refresh token expired', {
          code: 'TOKEN_EXPIRED',
          action: isAccess ? 'refresh' : 'login',
          hint: isAccess
            ? 'Обновите токен через POST /api/auth/refresh'
            : 'Войдите заново через POST /api/auth/login',
        });
      }
      throw new UnauthorizedError('Unauthorized');
    }
    if (payload.type !== expectedType) {
      throw new UnauthorizedError('Unauthorized');
    }
    return payload;
  }

  function verifyAccessToken(token) {
    return verifyToken(token, config.jwt.accessSecret, 'access');
  }

  function verifyRefreshToken(token) {
    return verifyToken(token, config.jwt.refreshSecret, 'refresh');
  }

  function decodeToken(token) {
    return jwt.decode(token);
  }

  return {
    issueTokenPair,
    verifyAccessToken,
    verifyRefreshToken,
    decodeToken,
    signAccessToken,
    signRefreshToken,
  };
}

const defaultTokenService = createTokenService();

module.exports = {
  createTokenService,
  tokenService: defaultTokenService,
  ...defaultTokenService,
};
