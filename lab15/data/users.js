/**
 * In-memory хранилище пользователей для задания 2.
 * Данные сбрасываются при перезапуске сервера.
 */

const initialUsers = [
  { id: 1, name: 'Иванов Иван', group: 'ББМО-01-23' },
  { id: 2, name: 'Петрова Анна', group: 'ББМО-02-23' },
  { id: 3, name: 'Сидоров Сидор', group: 'ББМО-01-23' },
];

let users = initialUsers.map((user) => ({ ...user }));
let nextId = users.length + 1;

/**
 * Возвращает копию списка пользователей.
 * @returns {Array<{id: number, name: string, group: string}>}
 */
function list() {
  return users.map((user) => ({ ...user }));
}

/**
 * Находит пользователя по ID.
 * @param {number} id
 * @returns {{id: number, name: string, group: string}|null}
 */
function find(id) {
  const user = users.find((item) => item.id === id);
  return user ? { ...user } : null;
}

/**
 * Создаёт пользователя с уникальным ID.
 * @param {{name: string, group: string}} data
 * @returns {{id: number, name: string, group: string}}
 */
function create(data) {
  const user = {
    id: nextId,
    name: data.name,
    group: data.group,
  };

  nextId += 1;
  users.push(user);

  return { ...user };
}

/**
 * Обновляет пользователя.
 * @param {number} id
 * @param {{name?: string, group?: string}} changes
 * @returns {{id: number, name: string, group: string}|null}
 */
function update(id, changes) {
  const index = users.findIndex((item) => item.id === id);

  if (index === -1) {
    return null;
  }

  users[index] = { ...users[index], ...changes };
  return { ...users[index] };
}

/**
 * Удаляет пользователя.
 * @param {number} id
 * @returns {{id: number, name: string, group: string}|null}
 */
function remove(id) {
  const index = users.findIndex((item) => item.id === id);

  if (index === -1) {
    return null;
  }

  const [removed] = users.splice(index, 1);
  return { ...removed };
}

module.exports = { list, find, create, update, remove };
