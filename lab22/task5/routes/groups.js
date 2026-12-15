'use strict';

const Router = require('@koa/router');

function createGroupsRouter(controller) {
  const router = new Router({ prefix: '/api/groups' });
  router.get('/', controller.list);
  router.post('/', controller.create);
  router.get('/:id/students', controller.getStudents);
  return router;
}

module.exports = { createGroupsRouter };
