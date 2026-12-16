'use strict';

const { createStudentsRouter } = require('./students');
const { createGroupsRouter } = require('./groups');
const { createMonitoringRouter } = require('./monitoring');

function createRoutes(controllers) {
  const routers = [
    createStudentsRouter(controllers.students),
    createGroupsRouter(controllers.groups),
    createMonitoringRouter(controllers.monitoring),
  ];
  return (app) => {
    for (const router of routers) {
      app.use(router.routes());
      app.use(router.allowedMethods());
    }
  };
}

module.exports = { createRoutes };
