'use strict';

const Router = require('@koa/router');

function createStudentsRouter(controller) {
  const router = new Router({ prefix: '/api/students' });
  router.get('/stats', controller.stats);
  router.get('/search', controller.search);
  router.get('/', controller.list);
  router.post('/batch', controller.batch);
  router.post('/', controller.create);
  router.get('/:id', controller.getById);
  router.put('/:id', controller.update);
  router.delete('/:id', controller.delete);
  return router;
}

module.exports = { createStudentsRouter };
