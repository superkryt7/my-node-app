'use strict';

const { tokenService: defaultTokenService } = require('../services/tokenService');
const { UnauthorizedError } = require('../utils/errors');

function createAuthMiddleware(tokenService = defaultTokenService) {
  return async function authMiddleware(ctx, next) {
    const header = ctx.get('Authorization') || '';
    const parts = header.split(' ');
    if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1].trim()) {
      throw new UnauthorizedError('Unauthorized');
    }
    const payload = tokenService.verifyAccessToken(parts[1].trim());
    const user = {
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
    };
    ctx.user = user;
    ctx.state.user = user;
    await next();
  };
}

module.exports = {
  createAuthMiddleware,
  authMiddleware: createAuthMiddleware(),
};
