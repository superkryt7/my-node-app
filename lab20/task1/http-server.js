#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №20, задание 1 (базовый уровень).
 * Простой HTTP-сервер на чистом модуле http.
 *
 * Запуск:
 *   node lab20/task1/http-server.js
 *   node lab20/task1/http-server.js --port 3000 --log lab20/task1/access.log
 */

const http = require('http');
const path = require('path');
const {
  GROUP,
  GROUP_NUMBER,
  STUDENT,
  sendHtml,
  sendJson,
  parseUrl,
  createLogger,
  htmlPage,
} = require('../lib/common');

const DEFAULT_PORT = 3000;
const LOG_FILE = path.join(__dirname, 'access.log');

const USAGE = `Использование: node lab20/task1/http-server.js [--port 3000] [--log <файл>]

  --port <номер>   порт сервера (по умолчанию 3000)
  --log <файл>     файл журнала запросов (по умолчанию lab20/task1/access.log)`;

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

function homePage(method, url) {
  return htmlPage('Лабораторная работа №20', [
    ['Группа', GROUP],
    ['Метод', method],
    ['URL', url],
  ], { heading: '=== Лабораторная работа №20 ===' });
}

function aboutPage() {
  return htmlPage('О студенте', [
    ['Группа', GROUP],
    ['Номер группы', GROUP_NUMBER],
    ['Студент', STUDENT],
  ], { heading: '=== О студенте ===' });
}

function notFoundPage(pathname) {
  return htmlPage('404 Not Found', [
    ['Путь', pathname],
    ['Подсказка', 'Доступны GET / и GET /about'],
  ], { heading: '=== 404 Not Found ===' });
}

function methodNotAllowedPage() {
  return htmlPage('405 Method Not Allowed', [
    ['Разрешённые методы', 'GET, HEAD'],
  ], { heading: '=== 405 Method Not Allowed ===' });
}

/** Создаёт HTTP-сервер задания 1 (без запуска). */
function createServer(options = {}) {
  const logger = options.logger || createLogger({
    file: options.logFile === undefined ? LOG_FILE : options.logFile,
    silent: options.silent,
  });

  const server = http.createServer((request, response) => {
    response.on('finish', () => {
      logger.log(request.method, request.url, response.statusCode);
    });

    const { pathname } = parseUrl(request.url);

    if (pathname === '/health') {
      sendJson(response, 200, { status: 'ok', group: GROUP });
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      sendHtml(response, 405, methodNotAllowedPage());
      return;
    }

    if (pathname === '/') {
      sendHtml(response, 200, homePage(request.method, request.url));
      return;
    }
    if (pathname === '/about') {
      sendHtml(response, 200, aboutPage());
      return;
    }

    sendHtml(response, 404, notFoundPage(pathname));
  });

  server.logger = logger;
  return server;
}

/** Запускает сервер и возвращает промис с работающим сервером. */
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
    console.log(`=== HTTP-сервер (группа ${GROUP}) ===`);
    console.log(`Сервер запущен на порту ${port}`);
    console.log(`Маршруты: GET /, GET /about, GET /health`);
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
  parseArgs,
  homePage,
  aboutPage,
  notFoundPage,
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
