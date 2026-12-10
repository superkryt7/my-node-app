/**
 * Автоматическая проверка API лабораторной работы №16.
 * Запускает приложение на свободном порту и выполняет запросы.
 *
 * Запуск: node lab16/test-api.js
 */

const assert = require('node:assert');
const http = require('node:http');
const app = require('./app');
const config = require('./config');
const rateLimiter = require('./middleware/rate-limiter');
const booksRouter = require('./routes/books');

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
   * Выполняет HTTP-запрос и разбирает тело.
   */
  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, options);
    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();

    let body = text;

    if (contentType.includes('application/json')) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    return { status: response.status, headers: response.headers, body, text };
  }

  /**
   * Формирует JSON-запрос с необязательным JWT.
   */
  function json(method, payload, token) {
    const headers = { 'Content-Type': 'application/json' };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    return {
      method,
      headers,
      body: JSON.stringify(payload),
    };
  }

  /**
   * Сырой HTTP-запрос для проверки сжатия.
   */
  function rawRequest(path, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = http.get(
        { host: '127.0.0.1', port, path, headers },
        (response) => {
          const chunks = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('end', () =>
            resolve({
              status: response.statusCode,
              headers: response.headers,
              body: Buffer.concat(chunks),
            })
          );
        }
      );

      req.on('error', reject);
    });
  }

  let adminToken;
  let readerToken;
  let createdId;

  try {
    await runTest('GET / возвращает HTML-страницу', async () => {
      const response = await request('/');

      assert.strictEqual(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/html/);
      assert.ok(response.text.includes('Лабораторная работа №16'));
      assert.ok(response.text.includes('ББМО-01-23'));
      assert.ok(response.text.includes('Список доступных маршрутов'));
      assert.ok(response.text.includes('Express.js'));
    });

    await runTest('GET /about возвращает информацию о разработчике', async () => {
      const response = await request('/about');

      assert.strictEqual(response.status, 200);
      assert.ok(response.text.includes('Супринович Владислав Вадимович'));
      assert.ok(response.text.includes('478'));
      assert.ok(response.text.includes('18'));
    });

    await runTest('GET /contacts возвращает контакты', async () => {
      const response = await request('/contacts');

      assert.strictEqual(response.status, 200);
      assert.ok(response.text.includes('@'));
      assert.ok(response.text.includes('github.com/superkryt7'));
    });

    await runTest('POST /auth/register регистрирует пользователя', async () => {
      const response = await request(
        '/auth/register',
        json('POST', {
          email: `student${Date.now()}@example.com`,
          password: 'secret123',
          name: 'Тестовый Студент',
        })
      );

      assert.strictEqual(response.status, 201);
      assert.strictEqual(response.body.user.role, 'reader');
      assert.strictEqual(response.body.user.passwordHash, undefined);
    });

    await runTest('POST /auth/register с коротким паролем → 400', async () => {
      const response = await request(
        '/auth/register',
        json('POST', {
          email: 'bad@example.com',
          password: '123',
          name: 'Плохой Пароль',
        })
      );

      assert.strictEqual(response.status, 400);
      assert.strictEqual(response.body.status, 400);
    });

    await runTest('POST /auth/login выдаёт JWT администратору', async () => {
      const response = await request(
        '/auth/login',
        json('POST', {
          email: 'admin@library.local',
          password: 'admin123',
        })
      );

      assert.strictEqual(response.status, 200);
      assert.ok(typeof response.body.token === 'string');
      assert.strictEqual(response.body.user.role, 'admin');

      adminToken = response.body.token;
    });

    await runTest('POST /auth/login выдаёт JWT читателю', async () => {
      const response = await request(
        '/auth/login',
        json('POST', {
          email: 'reader@library.local',
          password: 'reader123',
        })
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.user.role, 'reader');

      readerToken = response.body.token;
    });

    await runTest('POST /auth/login с неверным паролем → 401', async () => {
      const response = await request(
        '/auth/login',
        json('POST', {
          email: 'admin@library.local',
          password: 'wrong-password',
        })
      );

      assert.strictEqual(response.status, 401);
    });

    await runTest('GET /auth/me возвращает текущего пользователя', async () => {
      const response = await request('/auth/me', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.email, 'admin@library.local');
    });

    await runTest('GET /api/books возвращает массив из 100 книг', async () => {
      const response = await request('/api/books');

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(response.body));
      assert.strictEqual(response.body.length, 100);
      assert.ok(response.body[0].title);
      assert.ok(response.body[0].isbn);
    });

    await runTest('GET /api/books/1 возвращает книгу с отзывами', async () => {
      const response = await request('/api/books/1');

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.id, 1);
      assert.ok(Array.isArray(response.body.reviews));
    });

    await runTest('GET /api/books/99999 → 404', async () => {
      const response = await request('/api/books/99999');

      assert.strictEqual(response.status, 404);
      assert.strictEqual(response.body.status, 404);
    });

    await runTest('POST /api/books без токена → 401', async () => {
      const response = await request(
        '/api/books',
        json('POST', {
          title: 'Без токена',
          author: 'Аноним',
          year: 2000,
        })
      );

      assert.strictEqual(response.status, 401);
    });

    await runTest('POST /api/books читателем → 403', async () => {
      const response = await request(
        '/api/books',
        json(
          'POST',
          { title: 'Читательская книга', author: 'Читатель', year: 2000 },
          readerToken
        )
      );

      assert.strictEqual(response.status, 403);
    });

    await runTest('POST /api/books администратором → 201', async () => {
      const response = await request(
        '/api/books',
        json(
          'POST',
          {
            title: 'Тестовая книга ЛР16',
            author: 'Тестовый Автор',
            year: 2001,
            genre: 'роман',
            copies: 3,
          },
          adminToken
        )
      );

      assert.strictEqual(response.status, 201);
      assert.ok(Number.isInteger(response.body.id));
      assert.match(response.body.isbn, /^\d{13}$/);
      assert.strictEqual(response.body.available, true);

      createdId = response.body.id;
    });

    await runTest('POST /api/books с дубликатом → 409', async () => {
      const response = await request(
        '/api/books',
        json(
          'POST',
          {
            title: 'Тестовая книга ЛР16',
            author: 'Тестовый Автор',
            year: 2001,
          },
          adminToken
        )
      );

      assert.strictEqual(response.status, 409);
    });

    await runTest('POST /api/books с неверным годом → 400', async () => {
      const response = await request(
        '/api/books',
        json(
          'POST',
          { title: 'Будущая книга', author: 'Фантаст', year: 3000 },
          adminToken
        )
      );

      assert.strictEqual(response.status, 400);
      assert.ok(Array.isArray(response.body.details));
    });

    await runTest('PUT /api/books/:id обновляет книгу', async () => {
      const response = await request(
        `/api/books/${createdId}`,
        json('PUT', { year: 2020, genre: 'фантастика' }, adminToken)
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.year, 2020);
      assert.strictEqual(response.body.genre, 'фантастика');
    });

    await runTest('PUT /api/books/:id с пустым телом → 400', async () => {
      const response = await request(
        `/api/books/${createdId}`,
        json('PUT', {}, adminToken)
      );

      assert.strictEqual(response.status, 400);
    });

    await runTest('GET /api/books?author= фильтрует по автору', async () => {
      const response = await request(
        `/api/books?author=${encodeURIComponent('Тестовый Автор')}`
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.total, 1);
      assert.strictEqual(response.body.books[0].author, 'Тестовый Автор');
    });

    await runTest('GET /api/books?yearFrom=&yearTo= фильтрует диапазон', async () => {
      const response = await request(
        '/api/books?yearFrom=1950&yearTo=1960&limit=100'
      );

      assert.strictEqual(response.status, 200);
      assert.ok(response.body.total > 0);

      for (const book of response.body.books) {
        assert.ok(book.year >= 1950 && book.year <= 1960);
      }
    });

    await runTest('GET /api/books?limit=&page= выполняет пагинацию', async () => {
      const response = await request('/api/books?limit=5&page=2');

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.limit, 5);
      assert.strictEqual(response.body.page, 2);
      assert.strictEqual(response.body.books.length, 5);
      assert.strictEqual(response.body.total, 101);
      assert.strictEqual(response.body.books[0].id, 6);
    });

    await runTest('GET /api/books?sort=title сортирует по названию', async () => {
      const response = await request('/api/books?sort=title&limit=100');
      const titles = response.body.books.map((book) => book.title);
      const sorted = [...titles].sort((a, b) => a.localeCompare(b, 'ru'));

      assert.deepStrictEqual(titles, sorted);
    });

    await runTest('GET /api/books?sort=-year сортирует по убыванию года', async () => {
      const response = await request('/api/books?sort=-year&limit=100');
      const years = response.body.books.map((book) => book.year);
      const sorted = [...years].sort((a, b) => b - a);

      assert.deepStrictEqual(years, sorted);
    });

    await runTest('GET /api/books?search= ищет по названию и автору', async () => {
      const response = await request(
        `/api/books?search=${encodeURIComponent('война')}&limit=100`
      );

      assert.ok(response.body.total > 0);

      for (const book of response.body.books) {
        const haystack = `${book.title} ${book.author}`.toLowerCase();
        assert.ok(haystack.includes('война'));
      }
    });

    await runTest('GET /api/books?sort=bad → 400', async () => {
      const response = await request('/api/books?sort=bad');

      assert.strictEqual(response.status, 400);
    });

    await runTest('GET /api/books/search?author= ищет по автору', async () => {
      const response = await request(
        `/api/books/search?author=${encodeURIComponent('Толстой')}`
      );

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(response.body));
      assert.ok(response.body.length > 0);

      for (const book of response.body) {
        assert.ok(book.author.includes('Толстой'));
      }
    });

    await runTest('GET /api/books/stats возвращает статистику', async () => {
      const response = await request('/api/books/stats');

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.total, 101);
      assert.ok(response.body.byAuthor);
      assert.ok(response.body.byGenre);
      assert.ok(response.body.oldestYear <= response.body.newestYear);
      assert.strictEqual(response.body.group, 'ББМО-01-23');
    });

    await runTest('GET /api/books/available возвращает доступные книги', async () => {
      const response = await request('/api/books/available');

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(response.body));
      assert.ok(response.body.length > 0);

      for (const book of response.body) {
        assert.strictEqual(book.available, true);
      }
    });

    await runTest('GET /api/books/recommendations рекомендует по жанру', async () => {
      const response = await request(
        `/api/books/recommendations?genre=${encodeURIComponent('фантастика')}`
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.genre, 'фантастика');
      assert.ok(Array.isArray(response.body.books));

      for (const book of response.body.books) {
        assert.strictEqual(book.genre, 'фантастика');
        assert.strictEqual(book.available, true);
      }
    });

    await runTest('POST /api/books/:id/reviews добавляет отзыв', async () => {
      const response = await request(
        '/api/books/1/reviews',
        json('POST', { rating: 5, comment: 'Отличная книга!' }, readerToken)
      );

      assert.strictEqual(response.status, 201);
      assert.strictEqual(response.body.rating, 5);
      assert.ok(Number.isInteger(response.body.id));

      const book = await request('/api/books/1');
      assert.ok(book.body.reviews.some((review) => review.id === response.body.id));
    });

    await runTest('GET /api/books/export?format=csv отдаёт CSV', async () => {
      const response = await request('/api/books/export?format=csv');

      assert.strictEqual(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/csv/);
      assert.ok(response.text.includes('title,author,year,genre,isbn,copies'));
    });

    await runTest('GET /api/books/export?format=json отдаёт JSON', async () => {
      const response = await request('/api/books/export?format=json');

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(response.body));
      assert.strictEqual(response.body.length, 101);
    });

    await runTest('POST /api/books/import импортирует книгу из CSV', async () => {
      const csv = [
        'title,author,year,genre,isbn,copies',
        'Импортированная книга,Импорт Автор,2005,роман,,2',
      ].join('\n');

      const response = await request(
        '/api/books/import',
        json('POST', { csv }, adminToken)
      );

      assert.strictEqual(response.status, 201);
      assert.strictEqual(response.body.imported, 1);
      assert.strictEqual(response.body.skipped, 0);
    });

    await runTest('POST /api/books/import пропускает дубликаты', async () => {
      const csv = [
        'title,author,year,genre,isbn,copies',
        'Импортированная книга,Импорт Автор,2005,роман,,2',
      ].join('\n');

      const response = await request(
        '/api/books/import',
        json('POST', { csv }, adminToken)
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.imported, 0);
      assert.strictEqual(response.body.skipped, 1);
    });

    await runTest('POST /api/books/import без токена → 401', async () => {
      const response = await request(
        '/api/books/import',
        json('POST', { csv: 'title,author,year\nКнига,Автор,2000' })
      );

      assert.strictEqual(response.status, 401);
    });

    await runTest('GET /api/admin/users читателем → 403', async () => {
      const response = await request('/api/admin/users', {
        headers: { Authorization: `Bearer ${readerToken}` },
      });

      assert.strictEqual(response.status, 403);
    });

    await runTest('GET /api/admin/users администратором → 200', async () => {
      const response = await request('/api/admin/users', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(response.body));
      assert.ok(response.body.length >= 3);
    });

    await runTest('GET /api/admin/stats возвращает расширенную статистику', async () => {
      const response = await request('/api/admin/stats', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      assert.strictEqual(response.status, 200);
      assert.ok(response.body.library.total >= 100);
      assert.ok(response.body.users.total >= 3);
    });

    await runTest('GET /error возвращает 500 JSON', async () => {
      const response = await request('/error');

      assert.strictEqual(response.status, 500);
      assert.strictEqual(response.body.error, 'Внутренняя ошибка сервера');
      assert.strictEqual(response.body.status, 500);
    });

    await runTest('GET /async-error возвращает 500 JSON', async () => {
      const response = await request('/async-error');

      assert.strictEqual(response.status, 500);
      assert.strictEqual(response.body.status, 500);
    });

    await runTest('GET /unknown → 404 JSON', async () => {
      const response = await request('/unknown');

      assert.strictEqual(response.status, 404);
      assert.strictEqual(response.body.status, 404);
    });

    await runTest('Кэширование GET-запросов: второй запрос HIT', async () => {
      booksRouter.cache.clear();

      const first = await request('/api/books/stats');
      const second = await request('/api/books/stats');

      assert.strictEqual(first.headers.get('x-cache'), 'MISS');
      assert.strictEqual(second.headers.get('x-cache'), 'HIT');
    });

    await runTest('Сжатие ответа: Content-Encoding gzip', async () => {
      const response = await rawRequest('/api/books', {
        'Accept-Encoding': 'gzip, deflate',
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.headers['content-encoding'], 'gzip');
      assert.ok(response.body.length > 0);
    });

    await runTest('Rate limiter возвращает 429 и заголовки', async () => {
      const oldMax = config.rateLimit.max;
      config.rateLimit.max = 2;
      rateLimiter.reset();

      try {
        await request('/api/books/stats');
        await request('/api/books/stats');
        const third = await request('/api/books/stats');

        assert.strictEqual(third.status, 429);
        assert.strictEqual(third.headers.get('x-ratelimit-limit'), '2');
        assert.ok(third.headers.get('retry-after'));
      } finally {
        config.rateLimit.max = oldMax;
        rateLimiter.reset();
      }
    });

    await runTest('GET /api-docs отдаёт Swagger UI', async () => {
      const response = await request('/api-docs/');

      assert.strictEqual(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/html/);
      assert.ok(response.text.toLowerCase().includes('swagger'));
    });

    await runTest('GET /api-docs.json отдаёт OpenAPI-спецификацию', async () => {
      const response = await request('/api-docs.json');

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.openapi, '3.0.3');
      assert.ok(response.body.paths['/api/books']);
    });

    await runTest('DELETE /api/books/:id удаляет книгу', async () => {
      const response = await request(`/api/books/${createdId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.body.success, true);

      const repeated = await request(`/api/books/${createdId}`);
      assert.strictEqual(repeated.status, 404);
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
