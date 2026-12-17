'use strict';

const adminController = require('../controllers/adminController');
const { listUsersQuerySchema, loginAttemptsQuerySchema } = require('../utils/validation');
const { validateQuery } = require('../middleware/validation');
const { requireRole } = require('../middleware/role');

function registerAdminRoutes(router, deps = {}) {
  const authMiddleware = deps.authMiddleware;
  const adminOnly = [authMiddleware, requireRole('admin')];
  router.get(
    '/api/admin/users',
    ...adminOnly,
    validateQuery(listUsersQuerySchema),
    adminController.listUsers,
  );
  router.get(
    '/api/admin/login-attempts',
    ...adminOnly,
    validateQuery(loginAttemptsQuerySchema),
    adminController.listLoginAttempts,
  );
}

module.exports = {
  registerAdminRoutes,
};
