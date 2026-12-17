'use strict';

const Router = require('@koa/router');
const usersController = require('../controllers/users');

function createUsersRouter() {
  const router = new Router();
  router.get('/api/users', usersController.list);
  router.get('/api/users/:id', usersController.getById);
  router.post('/api/users', usersController.create);
  router.put('/api/users/:id', usersController.update);
  router.delete('/api/users/:id', usersController.remove);
  return router;
}

module.exports = {
  createUsersRouter,
};
