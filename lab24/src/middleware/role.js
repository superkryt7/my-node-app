'use strict';

const { UnauthorizedError, ForbiddenError } = require('../utils/errors');

function requireRole(...roles) {
  return async function requireRoleMiddleware(ctx, next) {
    const user = ctx.state.user || ctx.user;
    if (!user) throw new UnauthorizedError('Unauthorized');
    if (!roles.includes(user.role)) {
      const label = roles.join('/');
      throw new ForbiddenError(`Forbidden: ${label} role required`);
    }
    await next();
  };
}

module.exports = {
  requireRole,
};
