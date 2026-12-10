#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №20, задание 3 (продвинутый уровень).
 * Чтение тела запроса: JSON, form-urlencoded, text/plain, binary.
 *
 * Запуск:
 *   node lab20/task3/body-server.js
 */

const http = require('http');
const path = require('path');
const {
  GROUP,
  MAX_BODY_SIZE,
  parseUrl,
  readBody,
  createLogger,
  send,
  sendHtml,
  sendJson,
  sendText,
  formatBytes,
  htmlPage,
} = require('../lib/common');

const DEFAULT_PORT = 3000;
const LOG_FILE = path.join(__dirname, 'access.log');

const USAGE = `Использование: node lab20/task3/body-server.js [--port 3000] [--log <файл>]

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

function contentTypeOf(request) {
  return String(request.headers['content-type'] || 'text/plain').toLowerCase();
}

/** POST /echo — возвращает тело обратно с учётом Content-Type. */
function echoBody(request, response, body) {
  const contentType = contentTypeOf(request);
  const raw = body.buffer.toString('utf8');

  if (contentType.includes('application/json')) {
    let parsed;
    try {
      parsed = JSON.parse(raw || 'null');
    } catch (_) {
      sendJson(response, 400, {
        error: 'Invalid JSON',
        message: 'Тело не является корректным JSON',
      });
      return;
    }

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      sendJson(response, 200, { ...parsed, group: GROUP });
    } else {
      sendJson(response, 200, { data: parsed, group: GROUP });
    }
    return;
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    sendJson(response, 200, Object.fromEntries(new URLSearchParams(raw)));
    return;
  }

  if (contentType.includes('application/octet-stream')) {
    send(response, 200, body.buffer, { contentType: 'application/octet-stream' });
    return;
  }

  sendText(response, 200, raw);
}

/** POST /form — разбор form-data в объект. */
function parseForm(request, response, body) {
  const contentType = contentTypeOf(request);
  const raw = body.buffer.toString('utf8');

  if (contentType.includes('application/json')) {
    try {
      sendJson(response, 200, JSON.parse(raw || '{}'));
    } catch (_) {
      sendJson(response, 400, { error: 'Invalid JSON' });
    }
    return;
  }

  const data = Object.fromEntries(new URLSearchParams(raw));
  sendJson(response, 200, data);
}

function createServer(options = {}) {
  const logger = options.logger || createLogger({
    file: options.logFile === undefined ? LOG_FILE : options.logFile,
    silent: options.silent,
  });

  const server = http.createServer((request, response) => {
    let bodyInfo = '';

    response.on('finish', () => {
      logger.log(request.method, request.url, response.statusCode, bodyInfo);
    });

    const { pathname } = parseUrl(request.url);

    if (pathname === '/health') {
      sendJson(response, 200, { status: 'ok', group: GROUP });
      return;
    }

    if (pathname === '/') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.setHeader('Allow', 'GET, HEAD');
        sendJson(response, 405, { error: 'Method Not Allowed' });
        return;
      }
      sendHtml(
        response,
        200,
        htmlPage('Чтение тела запроса', [
          ['POST /echo', 'эхо тела запроса с учётом Content-Type'],
          ['POST /form', 'разбор application/x-www-form-urlencoded'],
          ['Ограничение', formatBytes(MAX_BODY_SIZE)],
        ], { heading: '=== Чтение тела запроса ===' }),
      );
      return;
    }

    if (pathname !== '/echo' && pathname !== '/form') {
      sendHtml(
        response,
        404,
        htmlPage('404 Not Found', [['Путь', pathname]], {
          heading: '=== 404 Not Found ===',
        }),
      );
      return;
    }

    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      sendJson(response, 405, { error: 'Method Not Allowed', allowed: ['POST'] });
      return;
    }

    readBody(request, MAX_BODY_SIZE)
      .then((body) => {
        bodyInfo = `body=${formatBytes(body.size)}`;
        if (pathname === '/echo') echoBody(request, response, body);
        else parseForm(request, response, body);
      })
      .catch((error) => {
        if (error.code === 'PAYLOAD_TOO_LARGE') {
          bodyInfo = `body>=${formatBytes(error.limit)}`;
          sendJson(response, 413, {
            error: 'Payload Too Large',
            message: `Максимальный размер тела — ${formatBytes(error.limit)}`,
            limit: error.limit,
          });
          return;
        }
        sendJson(response, 500, { error: 'Internal Server Error', message: error.message });
      });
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
    console.log(`=== Чтение тела запроса (группа ${GROUP}) ===`);
    console.log(`Сервер запущен на порту ${port}`);
    console.log(`Лимит тела: ${formatBytes(MAX_BODY_SIZE)}`);
    console.log('Маршруты: POST /echo, POST /form');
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
  echoBody,
  parseForm,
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
