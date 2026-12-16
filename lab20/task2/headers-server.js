#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №20, задание 2 (средний уровень).
 * Чтение входящих и установка исходящих HTTP-заголовков.
 *
 * Запуск:
 *   node lab20/task2/headers-server.js
 */

const http = require('http');
const path = require('path');
const {
  GROUP,
  parseUrl,
  createLogger,
  headerValue,
  sendHtml,
  sendJson,
  sendText,
  htmlPage,
} = require('../lib/common');

const DEFAULT_PORT = 3000;
const LOG_FILE = path.join(__dirname, 'access.log');

const USAGE = `Использование: node lab20/task2/headers-server.js [--port 3000] [--log <файл>]

  --port <номер>   порт сервера (по умолчанию 3000)
  --log <файл>     файл журнала запросов`;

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

/** GET /headers — все входящие заголовки плюс данные запроса. */
function headersPayload(request) {
  return {
    headers: request.headers,
    method: request.method,
    url: request.url,
    httpVersion: request.httpVersion,
  };
}

/** GET /headers/set — установка исходящих заголовков. */
function applyCustomHeaders(response) {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('X-Powered-By', 'Node.js');
  response.setHeader('X-Group', headerValue(GROUP));
  response.setHeader('Cache-Control', 'no-cache');

  // Демонстрация removeHeader(): заголовок сначала устанавливается,
  // затем удаляется до отправки ответа.
  response.setHeader('X-Remove-Me', 'temporary');
  response.removeHeader('X-Remove-Me');
}

/** GET /headers/check — проверка наличия заголовков. */
function checkHeaders(response) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('X-Group', headerValue(GROUP));

  const result = {
    hasContentType: response.hasHeader('Content-Type'),
    hasXGroup: response.hasHeader('X-Group'),
    hasUnknown: response.hasHeader('X-Unknown'),
    xGroupValue: GROUP,
  };

  response.setHeader('X-Remove-Me', 'temporary');
  result.hasXRemoveMeBeforeRemove = response.hasHeader('X-Remove-Me');
  response.removeHeader('X-Remove-Me');
  result.hasXRemoveMeAfterRemove = response.hasHeader('X-Remove-Me');

  return result;
}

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
      sendJson(response, 405, { error: 'Method Not Allowed', allowed: ['GET', 'HEAD'] });
      return;
    }

    if (pathname === '/headers') {
      sendJson(response, 200, headersPayload(request));
      return;
    }

    if (pathname === '/headers/set') {
      applyCustomHeaders(response);
      sendHtml(
        response,
        200,
        htmlPage('Установленные заголовки', [
          ['Content-Type', 'text/html; charset=utf-8'],
          ['X-Powered-By', 'Node.js'],
          ['X-Group', GROUP],
          ['Cache-Control', 'no-cache'],
          ['X-Remove-Me', 'удалён через removeHeader()'],
        ], { heading: '=== Заголовки ответа установлены ===' }),
        { 'X-Powered-By': 'Node.js', 'X-Group': headerValue(GROUP), 'Cache-Control': 'no-cache' },
      );
      return;
    }

    if (pathname === '/headers/check') {
      sendJson(response, 200, checkHeaders(response));
      return;
    }

    if (pathname === '/') {
      sendText(
        response,
        200,
        [
          `HTTP-заголовки, группа ${GROUP}`,
          'GET /headers        — все входящие заголовки',
          'GET /headers/set    — установить исходящие заголовки',
          'GET /headers/check  — проверить наличие заголовков',
        ].join('\n'),
      );
      return;
    }

    sendHtml(
      response,
      404,
      htmlPage('404 Not Found', [
        ['Путь', pathname],
        ['Доступно', '/headers, /headers/set, /headers/check'],
      ], { heading: '=== 404 Not Found ===' }),
    );
  });

  server.logger = logger;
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
    console.log(`=== HTTP-заголовки (группа ${GROUP}) ===`);
    console.log(`Сервер запущен на порту ${port}`);
    console.log('Маршруты: GET /headers, GET /headers/set, GET /headers/check');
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
  headersPayload,
  applyCustomHeaders,
  checkHeaders,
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
