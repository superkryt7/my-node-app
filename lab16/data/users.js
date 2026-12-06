/**
 * In-memory хранилище пользователей и аутентификация (задание 5).
 * Пароли хранятся в виде bcrypt-хэшей.
 */

const bcrypt = require('bcryptjs');
const config = require('../config');
const HttpError = require('../utils/http-error');

let users = [];
let nextId = 1;

/**
 * Убирает из пользователя хэш пароля.
 * @param {Object} user
 * @returns {{id: number, email: string, name: string, role: string, createdAt: string}}
 */
function sanitize(user) {
  const { passwordHash, ...rest } = user;
  return { ...rest };
}

/**
 * Добавляет пользователя в хранилище.
 * @param {{email: string, password: string, name: string, role?: string}} data
 * @returns {Object}
 */
function addUser(data) {
  const email = String(data.email).trim().toLowerCase();

  if (users.some((user) => user.email === email)) {
    throw new HttpError(409, `Пользователь с email ${email} уже зарегистрирован`);
  }

  const user = {
    id: nextId,
    email,
    name: String(data.name).trim(),
    role: data.role === 'admin' ? 'admin' : 'reader',
    passwordHash: bcrypt.hashSync(data.password, 10),
    createdAt: new Date().toISOString(),
  };

  nextId += 1;
  users.push(user);

  return sanitize(user);
}

// Демонстрационные пользователи.
for (const demo of config.demoUsers) {
  addUser(demo);
}

/**
 * Регистрирует нового читателя.
 * @param {{email: string, password: string, name: string}} data
 * @returns {Object}
 */
function register(data) {
  return addUser({ ...data, role: 'reader' });
}

/**
 * Проверяет email и пароль.
 * @param {string} email
 * @param {string} password
 * @returns {Object|null}
 */
function authenticate(email, password) {
  const normalized = String(email).trim().toLowerCase();
  const user = users.find((item) => item.email === normalized);

  if (!user) {
    return null;
  }

  if (!bcrypt.compareSync(password, user.passwordHash)) {
    return null;
  }

  return sanitize(user);
}

/**
 * Находит пользователя по ID.
 * @param {number} id
 * @returns {Object|null}
 */
function findById(id) {
  const user = users.find((item) => item.id === id);
  return user ? sanitize(user) : null;
}

/**
 * Список пользователей без паролей.
 * @returns {Array<Object>}
 */
function list() {
  return users.map(sanitize);
}

/**
 * Удаляет пользователя.
 * @param {number} id
 * @returns {Object|null}
 */
function remove(id) {
  const index = users.findIndex((item) => item.id === id);

  if (index === -1) {
    return null;
  }

  const [removed] = users.splice(index, 1);
  return sanitize(removed);
}

module.exports = { register, authenticate, findById, list, remove };
