'use strict';

const Router = require('@koa/router');
const { registerUserRoutes } = require('./users');
const { registerAuthRoutes } = require('./auth');
const { registerAdminRoutes } = require('./admin');
const { registerMonitoringRoutes } = require('./monitoring');

function createApiRouter(deps = {}) {
  const router = new Router();
  registerMonitoringRoutes(router, deps.monitoringController);
  registerAuthRoutes(router);
  registerUserRoutes(router, deps);
  registerAdminRoutes(router, deps);
  return router;
}

module.exports = {
  createApiRouter,
};
