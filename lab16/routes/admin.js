/**
 * Административные маршруты (задание 5).
 * Доступны только пользователям с ролью admin.
 */

const express = require('express');
const books = require('../data/books');
const users = require('../data/users');
const config = require('../config');
const HttpError = require('../utils/http-error');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { logOperation } = require('../utils/operation-log');

const router = express.Router();

router.use(requireAuth, requireAdmin);

// GET /api/admin/stats — расширенная статистика.
router.get('/stats', (req, res) => {
  res.json({
    library: books.stats(),
    users: {
      total: users.list().length,
      admins: users.list().filter((user) => user.role === 'admin').length,
      readers: users.list().filter((user) => user.role === 'reader').length,
    },
    group: config.baseGroup,
    generated: books.getGenerationInfo(),
  });
});

// GET /api/admin/users — список пользователей.
router.get('/users', (req, res) => {
  res.json(users.list());
});

// DELETE /api/admin/users/:id — удаление пользователя.
router.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'ID должен быть положительным целым числом');
  }

  if (id === req.user.id) {
    throw new HttpError(400, 'Нельзя удалить собственную учётную запись');
  }

  const removed = users.remove(id);

  if (!removed) {
    throw new HttpError(404, `Пользователь с ID ${id} не найден`);
  }

  logOperation('DELETE_USER', { id, email: removed.email }, req.user.email);

  res.json({
    success: true,
    message: `Пользователь с ID ${id} удалён`,
    user: removed,
  });
});

module.exports = router;
