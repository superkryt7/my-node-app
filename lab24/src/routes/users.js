'use strict';

const userController = require('../controllers/userController');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  searchQuerySchema,
  exportQuerySchema,
  importUsersSchema,
} = require('../utils/validation');
const { validateBody, validateQuery } = require('../middleware/validation');
const { requireRole } = require('../middleware/role');

function registerUserRoutes(router, deps = {}) {
  const authMiddleware = deps.authMiddleware;
  const avatarUpload = deps.avatarUpload;
  const adminOnly = [authMiddleware, requireRole('admin')];

  router.get('/api/users', validateQuery(listUsersQuerySchema), userController.list);
  router.get('/api/users/search', validateQuery(searchQuerySchema), userController.search);
  router.get('/api/users/stats', userController.stats);
  router.get('/api/users/export', validateQuery(exportQuerySchema), userController.exportCsv);
  router.post(
    '/api/users/import',
    ...adminOnly,
    validateBody(importUsersSchema),
    userController.importUsers,
  );
  router.post('/api/users', authMiddleware, validateBody(createUserSchema), userController.create);
  router.post(
    '/api/users/:id/avatar',
    authMiddleware,
    avatarUpload,
    userController.uploadAvatar,
  );
  router.get('/api/users/:id', userController.getById);
  router.put(
    '/api/users/:id',
    authMiddleware,
    validateBody(updateUserSchema),
    userController.update,
  );
  router.delete('/api/users/:id', authMiddleware, userController.remove);
}

module.exports = {
  registerUserRoutes,
};
