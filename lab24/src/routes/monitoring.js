'use strict';

function registerMonitoringRoutes(router, controller) {
  router.get('/health', controller.health);
  router.get('/ready', controller.ready);
  router.get('/metrics', controller.metrics);
  router.get('/api-docs.json', controller.docsJson);
  router.get('/api-docs', controller.docsUi);
  router.get('/api-docs/:asset', controller.docsAsset);
}

module.exports = {
  registerMonitoringRoutes,
};
