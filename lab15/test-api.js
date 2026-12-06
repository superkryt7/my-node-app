/**
 * Автоматическая проверка API лабораторной работы №15.
 * Запускает приложение на свободном порту и выполняет запросы.
 *
 * Запуск: node lab15/test-api.js
 */

const assert = require('node:assert');
const app = require('./app');

let passed = 0;
let failed = 0;

/**
 * Выполняет один тест и печатает результат.
 * @param {string} name
 * @param {Function} fn
 */
async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`✗ ${name}`);
    console.error(`  ${error.message}`);
  }
}

async function main() {
  const server = app.listen(0);

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  /**
   * Выполняет HTTP-запрос и возвращает статус и разобранное тело.
   */
  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, options);
    const text = await response.text();

    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }

    return { status: response.status, headers: response.headers, body };
  }

  /**
   * Формирует опции для JSON-запроса.
   */
  function json(method, payload) {
    return {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    };
  }

  try {
    await runTest('GET / возвращает HTML-страницу', async () => {
      const response = await request('/');

      assert.strictEqual(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/html/);
      assert.ok(response.body.includes('Лабораторная работа №15'));
      assert.ok(response.body.includes('478'));
      assert.ok(response.body.includes('Koa.js'));
    });

    await runTest('GET /api/users возвращает массив', async () => {
      const response = await request('/api/users');

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(response.body));
      assert.ok(response.body.length >= 3);
    });

    let userId;

    await runTest('POST /api/users создаёт пользователя', async () => {
      const response = await request(
        '/api/users',
        json('POST', { name: 'Тестов Тест', group: 'ББМО-03-23' })
      );

      assert.strictEqual(response.status, 201);
      assert.strictEqual(response.body.name, 'Тестов Тест');
      assert.ok(Number.isInteger(response.body.id));

      userId = response.body.id;
    });

    await runTest('POST /api/users с невалидными данными → 400', async () => {
      const response = await request(
        '/api/users',
        json('POST', { name: '' })
      );

      assert.strictEqual(response.status, 400);
      assert.strictEqual(response.body.status, 400);
      assert.ok(response.body.details.errors.length > 0);
    });

    await runTest('GET /api/users/:id возвращает пользователя', async () => {
      const response = await request(`/api/users/${userId}`);

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.id, userId);
    });

    await runTest('PUT /api/users/:id обновляет пользователя', async () => {
      const response = await request(
        `/api/users/${userId}`,
        json('PUT', { group: 'ББМО-04-23' })
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.group, 'ББМО-04-23');
    });

    await runTest('GET /api/users/99999 → 404', async () => {
      const response = await request('/api/users/99999');

      assert.strictEqual(response.status, 404);
      assert.strictEqual(response.body.status, 404);
    });

    await runTest('DELETE /api/users/:id удаляет пользователя', async () => {
      const response = await request(`/api/users/${userId}`, {
        method: 'DELETE',
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.success, true);

      const repeated = await request(`/api/users/${userId}`);
      assert.strictEqual(repeated.status, 404);
    });

    await runTest('GET /protected без Authorization → 401', async () => {
      const response = await request('/protected');

      assert.strictEqual(response.status, 401);
      assert.strictEqual(response.body.status, 401);
    });

    await runTest('GET /protected с Authorization → 200', async () => {
      const response = await request('/protected', {
        headers: { Authorization: 'Bearer test-token' },
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.message, 'Доступ разрешён');
    });

    await runTest('GET /error → 500 и JSON-описание', async () => {
      const response = await request('/error');

      assert.strictEqual(response.status, 500);
      assert.strictEqual(response.body.error, 'Внутренняя ошибка сервера');
      assert.strictEqual(response.body.status, 500);
    });

    await runTest('GET /students: пагинация по умолчанию', async () => {
      const response = await request('/students');

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.total, 50);
      assert.strictEqual(response.body.limit, 10);
      assert.strictEqual(response.body.offset, 0);
      assert.strictEqual(response.body.count, 10);
      assert.strictEqual(response.body.students.length, 10);
    });

    await runTest('GET /students?limit=5&offset=10', async () => {
      const response = await request('/students?limit=5&offset=10');

      assert.strictEqual(response.body.count, 5);
      assert.strictEqual(response.body.offset, 10);
      assert.strictEqual(response.body.students[0].id, 11);
    });

    await runTest('GET /students?sort=name сортирует по имени', async () => {
      const response = await request('/students?limit=50&sort=name');
      const names = response.body.students.map((student) => student.name);
      const sorted = [...names].sort((a, b) => a.localeCompare(b, 'ru'));

      assert.deepStrictEqual(names, sorted);
    });

    await runTest('GET /students?sort=-name сортирует по убыванию', async () => {
      const response = await request('/students?limit=50&sort=-name');
      const names = response.body.students.map((student) => student.name);
      const sorted = [...names].sort((a, b) => b.localeCompare(a, 'ru'));

      assert.deepStrictEqual(names, sorted);
    });

    await runTest('GET /students?search=Ан ищет по имени', async () => {
      const response = await request(
        `/students?search=${encodeURIComponent('Ан')}&limit=50`
      );

      assert.ok(response.body.total > 0);

      for (const student of response.body.students) {
        assert.ok(student.name.toLowerCase().includes('ан'));
      }
    });

    await runTest('GET /students?group=... фильтрует по группе', async () => {
      const group = 'ББМО-01-23';
      const response = await request(
        `/students?group=${encodeURIComponent(group)}&limit=50`
      );

      assert.strictEqual(response.body.total, 10);

      for (const student of response.body.students) {
        assert.strictEqual(student.group, group);
      }
    });

    await runTest('GET /students/1 возвращает студента', async () => {
      const response = await request('/students/1');

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.id, 1);
    });

    await runTest('GET /students/99999 → 404', async () => {
      const response = await request('/students/99999');

      assert.strictEqual(response.status, 404);
      assert.strictEqual(response.body.status, 404);
    });

    let studentId;

    await runTest('POST /students создаёт студента', async () => {
      const response = await request(
        '/students',
        json('POST', {
          name: 'Тестова Анна',
          group: 'ББМО-02-23',
          course: 2,
        })
      );

      assert.strictEqual(response.status, 201);
      assert.ok(Number.isInteger(response.body.id));

      studentId = response.body.id;
    });

    await runTest('POST /students с невалидным course → 400', async () => {
      const response = await request(
        '/students',
        json('POST', {
          name: 'Ошибкин Олег',
          group: 'ББМО-02-23',
          course: 9,
        })
      );

      assert.strictEqual(response.status, 400);
      assert.strictEqual(response.body.status, 400);
    });

    await runTest('PUT /students/:id обновляет студента', async () => {
      const response = await request(
        `/students/${studentId}`,
        json('PUT', { course: 4 })
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.course, 4);
    });

    await runTest('DELETE /students/:id удаляет студента', async () => {
      const response = await request(`/students/${studentId}`, {
        method: 'DELETE',
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.success, true);

      const repeated = await request(`/students/${studentId}`);
      assert.strictEqual(repeated.status, 404);
    });

    await runTest('GET /students/groups возвращает статистику', async () => {
      const response = await request('/students/groups');

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.totalGroups, 5);

      const total = response.body.groups.reduce(
        (sum, group) => sum + group.count,
        0
      );

      assert.strictEqual(total, 50);

      for (const group of response.body.groups) {
        assert.ok(group.groupNumber >= 1 && group.groupNumber <= 5);
        assert.strictEqual(typeof group.averageCourse, 'number');
      }
    });

    await runTest('GET /unknown → 404 JSON', async () => {
      const response = await request('/unknown');

      assert.strictEqual(response.status, 404);
      assert.strictEqual(response.body.status, 404);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`\nПройдено: ${passed}, провалено: ${failed}`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('Ошибка запуска тестов:', error);
  process.exitCode = 1;
});
