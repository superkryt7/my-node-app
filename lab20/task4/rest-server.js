#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №20, задание 4 (сложный уровень).
 * Маршрутизация по request.url и request.method: параметры пути,
 * query-параметры и REST API без фреймворков.
 *
 * Запуск:
 *   node lab20/task4/rest-server.js
 */

const http = require('http');
const path = require('path');
const {
  GROUP,
  parseUrl,
  readBody,
  createLogger,
  sendJson,
  sendHtml,
  htmlPage,
} = require('../lib/common');

const DEFAULT_PORT = 3000;
const LOG_FILE = path.join(__dirname, 'access.log');

const USAGE = `Использование: node lab20/task4/rest-server.js [--port 3000] [--log <файл>]

  --port <номер>   порт сервера (по умолчанию 3000)
  --log <файл>     файл журнала запросов`;

const DEFAULT_STUDENTS = [
  { id: 1, name: 'Иван', group: GROUP, course: 4 },
  { id: 2, name: 'Мария', group: GROUP, course: 3 },
  { id: 3, name: 'Пётр', group: 'ББМО-02-23', course: 2 },
];

function parseArgs(argv) {
  const options = { port: DEFAULT_PORT, log: LOG_FILE, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--port') {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 0 || value > 65535) {
        return { ...options, error: `некорректный порт: ${argv[i + 1]}` };
      }
      options.port = value;
      i += 1;
    } else if (arg === '--log') {
      options.log = argv[i + 1] || options.log;
      i += 1;
    } else {
      return { ...options, error: `неизвестный аргумент: ${arg}` };
    }
  }

  return options;
}

/** Хранилище студентов в памяти. */
class StudentStore {
  constructor(students = DEFAULT_STUDENTS) {
    this.items = students.map((student) => ({ ...student }));
    this.nextId = this.items.reduce((max, student) => Math.max(max, student.id), 0) + 1;
  }

  list(filter = {}) {
    let result = this.items.slice();
    if (filter.group) {
      result = result.filter((student) => student.group === filter.group);
    }
    if (filter.limit !== undefined) {
      result = result.slice(0, Math.max(0, Number(filter.limit)));
    }
    if (filter.offset !== undefined) {
      result = result.slice(Math.max(0, Number(filter.offset)));
    }
    return result;
  }

  find(id) {
    return this.items.find((student) => student.id === Number(id)) || null;
  }

  create(data) {
    const student = {
      id: this.nextId,
      name: String(data.name).trim(),
      group: data.group ? String(data.group) : GROUP,
      course: data.course === undefined ? 1 : Number(data.course),
    };
    this.nextId += 1;
    this.items.push(student);
    return student;
  }

  update(id, data) {
    const student = this.find(id);
    if (!student) return null;

    if (data.name !== undefined) student.name = String(data.name).trim();
    if (data.group !== undefined) student.group = String(data.group);
    if (data.course !== undefined) student.course = Number(data.course);
    return student;
  }

  remove(id) {
    const index = this.items.findIndex((student) => student.id === Number(id));
    if (index === -1) return null;
    const [removed] = this.items.splice(index, 1);
    return removed;
  }
}

/** Читает JSON-тело и отправляет 400 при ошибке. */
async function readJsonBody(request, response, limit) {
  const body = await readBody(request, limit);
  if (body.buffer.length === 0) return {};
  try {
    return JSON.parse(body.buffer.toString('utf8'));
  } catch (_) {
    sendJson(response, 400, { error: 'Invalid JSON', message: 'Тело не является JSON' });
    return null;
  }
}

function createRoutes(store) {
  return [
    {
      method: 'GET',
      pattern: /^\/api\/students$/,
      async handler({ response, query }) {
        const students = store.list({
          group: query.group,
          limit: query.limit,
          offset: query.offset,
        });
        sendJson(response, 200, students);
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/students\/(?<id>\d+)$/,
      async handler({ response, params }) {
        const student = store.find(params.id);
        if (!student) {
          sendJson(response, 404, { error: 'Not Found', id: Number(params.id) });
          return;
        }
        sendJson(response, 200, student);
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/students$/,
      async handler({ request, response }) {
        const data = await readJsonBody(request, response);
        if (data === null) return;
        if (!data.name || !String(data.name).trim()) {
          sendJson(response, 400, { error: 'Bad Request', message: 'Поле name обязательно' });
          return;
        }
        const student = store.create(data);
        response.setHeader('Location', `/api/students/${student.id}`);
        sendJson(response, 201, student);
      },
    },
    {
      method: 'PUT',
      pattern: /^\/api\/students\/(?<id>\d+)$/,
      async handler({ request, response, params }) {
        const data = await readJsonBody(request, response);
        if (data === null) return;
        const student = store.update(params.id, data);
        if (!student) {
          sendJson(response, 404, { error: 'Not Found', id: Number(params.id) });
          return;
        }
        sendJson(response, 200, student);
      },
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/students\/(?<id>\d+)$/,
      async handler({ response, params }) {
        const removed = store.remove(params.id);
        if (!removed) {
          sendJson(response, 404, { error: 'Not Found', id: Number(params.id) });
          return;
        }
        sendJson(response, 200, { deleted: true, id: removed.id });
      },
    },
    {
      method: 'GET',
      pattern: /^\/search$/,
      async handler({ response, query }) {
        const text = query.q || '';
        const limit = query.limit === undefined ? 10 : Number(query.limit);
        const results = store
          .list()
          .filter((student) => student.name.toLowerCase().includes(text.toLowerCase()))
          .slice(0, Math.max(0, limit));

        sendJson(response, 200, {
          query: text,
          limit,
          total: results.length,
          results,
        });
      },
    },
    {
      method: 'GET',
      pattern: /^\/users\/(?<userId>\d+)\/posts\/(?<postId>\d+)$/,
      async handler({ response, params }) {
        sendJson(response, 200, {
          group: GROUP,
          userId: Number(params.userId),
          postId: Number(params.postId),
          post: {
            title: `Пост #${params.postId} пользователя #${params.userId}`,
            tags: ['node', 'http', 'routing'],
          },
        });
      },
    },
  ];
}

function createServer(options = {}) {
  const logger = options.logger || createLogger({
    file: options.logFile === undefined ? LOG_FILE : options.logFile,
    prefix: `[${GROUP}] `,
    silent: options.silent,
  });
  const store = options.store || new StudentStore();
  const routes = createRoutes(store);

  const server = http.createServer((request, response) => {
    response.on('finish', () => {
      logger.log(request.method, request.url, response.statusCode);
    });

    const { pathname, query } = parseUrl(request.url);

    if (pathname === '/health') {
      sendJson(response, 200, { status: 'ok', group: GROUP });
      return;
    }

    if (pathname === '/') {
      sendHtml(
        response,
        200,
        htmlPage('REST API без фреймворков', [
          ['GET /api/students', 'список студентов'],
          ['GET /api/students?group=...', 'фильтрация по группе'],
          ['GET /api/students/:id', 'один студент'],
          ['POST /api/students', 'создание'],
          ['PUT /api/students/:id', 'обновление'],
          ['DELETE /api/students/:id', 'удаление'],
          ['GET /search?q=...&limit=...', 'поиск по имени'],
          ['GET /users/:userId/posts/:postId', 'параметры пути'],
        ], { heading: '=== REST API (группа ББМО-01-23) ===' }),
      );
      return;
    }

    const matches = routes.filter((route) => route.pattern.test(pathname));
    if (matches.length === 0) {
      sendJson(response, 404, { error: 'Not Found', path: pathname });
      return;
    }

    const method = request.method === 'HEAD' ? 'GET' : request.method;
    const route = matches.find((item) => item.method === method);
    if (!route) {
      response.setHeader('Allow', matches.map((item) => item.method).join(', '));
      sendJson(response, 405, {
        error: 'Method Not Allowed',
        method: request.method,
        allowed: matches.map((item) => item.method),
      });
      return;
    }

    const params = pathname.match(route.pattern).groups || {};
    Promise.resolve(route.handler({ request, response, params, query, store }))
      .catch((error) => {
        if (!response.headersSent) {
          sendJson(response, 500, { error: 'Internal Server Error', message: error.message });
        }
      });
  });

  server.logger = logger;
  server.store = store;
  return server;
}

function start(options = {}) {
  const port = options.port === undefined ? DEFAULT_PORT : Number(options.port);
  const server = createServer(options);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      resolve({ server, port: server.address().port, logger: server.logger });
    });
  });
}

function run(argv = []) {
  const options = parseArgs(argv);

  if (options.help) {
    console.log(USAGE);
    return Promise.resolve(0);
  }
  if (options.error) {
    console.error(`Ошибка: ${options.error}\n\n${USAGE}`);
    return Promise.resolve(1);
  }

  return start(options).then(({ server, port, logger }) => {
    console.log(`=== REST API на чистом http (группа ${GROUP}) ===`);
    console.log(`Сервер запущен на порту ${port}`);
    console.log('Маршруты: /api/students, /api/students/:id, /search, /users/:userId/posts/:postId');
    console.log(`Журнал запросов: ${options.log}`);
    console.log('Ctrl+C — остановка');

    return new Promise((resolve) => {
      const stop = () => {
        server.close(() => {
          console.log(`Сервер остановлен. Запросов в журнале: ${logger.lines.length}`);
          resolve(0);
        });
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  });
}

module.exports = {
  run,
  start,
  createServer,
  createRoutes,
  parseArgs,
  readJsonBody,
  StudentStore,
  DEFAULT_STUDENTS,
  DEFAULT_PORT,
  LOG_FILE,
  USAGE,
};

if (require.main === module) {
  run(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
