'use strict';

const Router = require('@koa/router');

function createMonitoringRouter(controller) {
  const router = new Router();
  router.get('/health', controller.health);
  router.get('/api/cache/stats', controller.cacheStats);
  router.get('/api/metrics', controller.metrics);
  return router;
}

module.exports = { createMonitoringRouter };
