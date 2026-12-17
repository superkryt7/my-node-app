'use strict';

const authController = require('../controllers/authController');
const { registerSchema, loginSchema, refreshSchema } = require('../utils/validation');
const { validateBody } = require('../middleware/validation');

function registerAuthRoutes(router) {
  router.post('/api/auth/register', validateBody(registerSchema), authController.register);
  router.post('/api/auth/login', validateBody(loginSchema), authController.login);
  router.post('/api/auth/refresh', validateBody(refreshSchema), authController.refresh);
  router.post('/api/auth/logout', validateBody(refreshSchema), authController.logout);
}

module.exports = {
  registerAuthRoutes,
};
