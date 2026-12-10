#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №20, задание 5 (экспертный уровень).
 * Полноценный HTTP/HTTPS-сервер на чистом модуле http:
 * middleware, статика, кэширование, стриминг, метрики и обработка ошибок.
 *
 * Запуск:
 *   node lab20/task5/http-advanced.js
 *   node lab20/task5/http-advanced.js --port 3000 --https-port 3443
 *   node lab20/task5/http-advanced.js --no-https
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const {
  GROUP,
  MAX_BODY_SIZE,
  timestamp,
  formatBytes,
  parseUrl,
  mimeType,
  headerValue,
  baseHeaders,
  send,
  sendHtml,
  sendJson,
  sendText,
  readBody,
  createLogger,
} = require('../lib/common');

const DEFAULT_PORT = 3000;
const DEFAULT_HTTPS_PORT = 3443;
const CACHE_TTL = 60 * 1000;
const BIG_FILE_SIZE = 4 * 1024 * 1024;

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const CERT_DIR = path.join(__dirname, 'certs');
const CERT_FILE = path.join(CERT_DIR, 'localhost-cert.pem');
const KEY_FILE = path.join(CERT_DIR, 'localhost-key.pem');
const LOG_FILE = path.join(__dirname, 'access.log');
const STREAM_FILE = path.join(__dirname, 'big-file.txt');

/** Порядок middleware — он же попадает в заголовок X-Middleware. */
const MIDDLEWARE_NAMES = ['timer', 'metrics', 'group', 'trace', 'cache', 'static', 'router'];

const USAGE = `Использование: node lab20/task5/http-advanced.js [опции]

  --port <номер>        порт HTTP-сервера (по умолчанию 3000)
  --https-port <номер>  порт HTTPS-сервера (по умолчанию 3443)
  --no-https            не запускать HTTPS-сервер
  --log <файл>          файл журнала (по умолчанию lab20/task5/access.log)
  --public <каталог>    каталог статики (по умолчанию lab20/public)
  --help                показать эту справку

Маршруты:
  GET  /                  главная страница
  GET  /static/*          статические файлы с ETag и 304
  GET  /stream            стриминг большого файла
  GET  /api/data          данные (in-memory кэш на 60 секунд)
  POST /api/data          изменение данных и инвалидация кэша
  GET  /middleware        список middleware
  GET  /metrics           метрики сервера
  GET  /health            проверка живости
  GET  /api/boom          демонстрация ошибки в middleware`;

/* ------------------------------------------------------------------ */
/* Разбор аргументов                                                   */
/* ------------------------------------------------------------------ */

function parseArgs(argv) {
  const options = {
    port: DEFAULT_PORT,
    httpsPort: DEFAULT_HTTPS_PORT,
    https: true,
    log: LOG_FILE,
    publicDir: PUBLIC_DIR,
    help: false,
  };

  const readNumber = (value, name) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0 || number > 65535) {
      return { error: `некорректный ${name}: ${value}` };
    }
    return { value: number };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--no-https') options.https = false;
    else if (arg === '--port') {
      const parsed = readNumber(argv[i + 1], 'порт');
      if (parsed.error) return { ...options, error: parsed.error };
      options.port = parsed.value;
      i += 1;
    } else if (arg === '--https-port') {
      const parsed = readNumber(argv[i + 1], 'HTTPS-порт');
      if (parsed.error) return { ...options, error: parsed.error };
      options.httpsPort = parsed.value;
      i += 1;
    } else if (arg === '--log') {
      options.log = argv[i + 1] || options.log;
      i += 1;
    } else if (arg === '--public') {
      options.publicDir = path.resolve(argv[i + 1] || options.publicDir);
      i += 1;
    } else {
      return { ...options, error: `неизвестный аргумент: ${arg}` };
    }
  }

  return options;
}

/* ------------------------------------------------------------------ */
/* In-memory кэш GET-ответов                                           */
/* ------------------------------------------------------------------ */

class MemoryCache {
  constructor(ttl = CACHE_TTL) {
    this.ttl = ttl;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    return entry;
  }

  set(key, value) {
    this.store.set(key, { ...value, expiresAt: Date.now() + this.ttl });
  }

  invalidate() {
    const removed = this.store.size;
    this.store.clear();
    return removed;
  }

  get size() {
    return this.store.size;
  }

  stats() {
    return {
      ttl: Math.floor(this.ttl / 1000),
      size: this.store.size,
      hits: this.hits,
      misses: this.misses,
    };
  }
}

/* ------------------------------------------------------------------ */
/* Метрики                                                             */
/* ------------------------------------------------------------------ */

class Metrics {
  constructor() {
    this.startedAt = Date.now();
    this.total = 0;
    this.byMethod = {};
    this.byStatus = {};
    this.streamedBytes = 0;
    this.streamedRequests = 0;
  }

  record(method, status) {
    this.total += 1;
    this.byMethod[method] = (this.byMethod[method] || 0) + 1;
    const key = String(status);
    this.byStatus[key] = (this.byStatus[key] || 0) + 1;
  }

  addStream(bytes) {
    this.streamedBytes += bytes;
    this.streamedRequests += 1;
  }

  snapshot() {
    return {
      group: GROUP,
      total: this.total,
      byMethod: { ...this.byMethod },
      byStatus: { ...this.byStatus },
      stream: {
        requests: this.streamedRequests,
        bytes: this.streamedBytes,
        human: formatBytes(this.streamedBytes),
      },
      uptime: Math.round((Date.now() - this.startedAt) / 1000),
      startedAt: timestamp(new Date(this.startedAt)),
    };
  }
}

/* ------------------------------------------------------------------ */
/* Вспомогательные функции                                             */
/* ------------------------------------------------------------------ */

/** Генерирует файл для стриминга, если его нет или размер отличается. */
function ensureBigFile(file = STREAM_FILE, size = BIG_FILE_SIZE) {
  const exists = fs.existsSync(file);
  if (exists && fs.statSync(file).size === size) return file;

  fs.mkdirSync(path.dirname(file), { recursive: true });
  const line = Buffer.from(
    'Стриминг большого файла: лабораторная работа №20, группа ' +
    `${GROUP}. Проверка pipe() и fs.createReadStream().\r\n`,
    'utf8',
  );
  const block = Buffer.concat(Array(64).fill(line));
  const parts = [];
  let written = 0;
  while (written + block.length < size) {
    parts.push(block);
    written += block.length;
  }
  parts.push(block.subarray(0, size - written));
  fs.writeFileSync(file, Buffer.concat(parts));
  return file;
}

/** ETag по размеру и времени изменения файла. */
function makeEtag(stat) {
  const hash = crypto
    .createHash('sha1')
    .update(`${stat.size}:${Math.floor(stat.mtimeMs)}`)
    .digest('hex')
    .slice(0, 16);
  return `"${hash}"`;
}

/** Проверяет, что путь находится внутри каталога. */
function isInside(parent, target) {
  const relative = path.relative(parent, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Сравнивает ETag без учёта кавычек и префикса W/. */
function normalizeEtag(value) {
  return String(value)
    .trim()
    .replace(/^W\//i, '')
    .replace(/^"|"$/g, '');
}

/** Ищет выход за пределы каталога статики. */
function isTraversal(relativePath) {
  return relativePath
    .split(/[\\/]+/)
    .some((segment) => segment === '..' || segment === '.');
}

function roundSeconds(date) {
  return Math.floor(date.getTime() / 1000) * 1000;
}

function errorPage(status, message) {
  return `<!DOCTYPE html>
<html lang="ru">
<head><meta charset="utf-8"><title>${status}</title></head>
<body>
  <h1>=== ${status} ===</h1>
  <p>${message}</p>
  <p>Группа: ${GROUP}</p>
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* Приложение: middleware + маршруты                                   */
/* ------------------------------------------------------------------ */

function createApp(options = {}) {
  const publicDir = path.resolve(options.publicDir || PUBLIC_DIR);
  const streamFile = options.streamFile || STREAM_FILE;
  const cache = options.cache || new MemoryCache(options.cacheTtl || CACHE_TTL);
  const metrics = options.metrics || new Metrics();
  const logger = options.logger || createLogger({
    file: options.logFile === undefined ? LOG_FILE : options.logFile,
    prefix: `[${GROUP}] `,
    silent: options.silent,
  });

  const data = {
    items: [
      { id: 1, name: 'Иван', group: GROUP },
      { id: 2, name: 'Мария', group: GROUP },
      { id: 3, name: 'Пётр', group: 'ББМО-02-23' },
    ],
    version: 1,
    updatedAt: timestamp(),
  };

  /* ------------------------- middleware ------------------------- */

  function timerMiddleware(request, response, next) {
    response.locals = response.locals || {};
    response.locals.startedAt = process.hrtime.bigint();
    next();
  }

  function metricsMiddleware(request, response, next) {
    response.on('finish', () => {
      metrics.record(request.method, response.statusCode);
      logger.log(request.method, request.url, response.statusCode);
    });
    next();
  }

  function groupMiddleware(request, response, next) {
    response.setHeader('X-Group', headerValue(GROUP));
    response.setHeader('X-Protocol', request.socket.encrypted ? 'https' : 'http');
    next();
  }

  function traceMiddleware(request, response, next) {
    response.setHeader('X-Middleware', MIDDLEWARE_NAMES.join(' -> '));
    next();
  }

  function cacheMiddleware(request, response, next) {
    if (request.method !== 'GET') return next();

    const { pathname } = parseUrl(request.url);
    if (!CACHEABLE_PATHS.has(pathname)) return next();

    const cached = cache.get(request.url);
    if (cached) {
      response.setHeader('X-Cache', 'HIT');
      response.setHeader('Cache-Control', `max-age=${Math.floor(cache.ttl / 1000)}`);
      response.setHeader('Content-Type', cached.contentType);
      response.statusCode = cached.status;
      response.end(cached.body);
      return;
    }

    response.setHeader('X-Cache', 'MISS');
    response.setHeader('Cache-Control', `max-age=${Math.floor(cache.ttl / 1000)}`);

    const chunks = [];
    const originalWrite = response.write.bind(response);
    const originalEnd = response.end.bind(response);

    const collect = (chunk, encoding) => {
      if (chunk === undefined || chunk === null) return;
      if (typeof chunk === 'string') chunks.push(Buffer.from(chunk, encoding || 'utf8'));
      else if (Buffer.isBuffer(chunk)) chunks.push(chunk);
      else chunks.push(Buffer.from(chunk));
    };

    response.write = (chunk, encoding, callback) => {
      collect(chunk, typeof encoding === 'string' ? encoding : undefined);
      return originalWrite(chunk, encoding, callback);
    };

    response.end = (chunk, encoding, callback) => {
      const body = typeof chunk === 'function' ? undefined : chunk;
      const callbackArg = typeof chunk === 'function' ? chunk : callback;
      const encodingArg = typeof encoding === 'string' ? encoding : undefined;
      collect(body, encodingArg);

      if (response.statusCode === 200) {
        cache.set(request.url, {
          status: response.statusCode,
          contentType: response.getHeader('Content-Type') || 'text/html; charset=utf-8',
          body: Buffer.concat(chunks),
        });
      }

      return originalEnd(chunk, encoding, callbackArg);
    };

    next();
  }

  function staticMiddleware(request, response, next) {
    const { pathname } = parseUrl(request.url);
    if (pathname !== '/static' && !pathname.startsWith('/static/')) return next();

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      sendJson(response, 405, { error: 'Method Not Allowed', allowed: ['GET', 'HEAD'] });
      return;
    }

    const relativePath = pathname === '/static'
      ? 'index.html'
      : pathname.slice('/static/'.length) || 'index.html';

    if (isTraversal(relativePath)) {
      sendText(
        response,
        403,
        `403 Forbidden\nВыход за пределы каталога статики запрещён: ${relativePath}\nГруппа: ${GROUP}\n`,
      );
      return;
    }

    const target = path.resolve(publicDir, relativePath);
    if (!isInside(publicDir, target)) {
      sendText(response, 403, `403 Forbidden\nПуть вне каталога статики: ${relativePath}\n`);
      return;
    }

    fs.stat(target, (error, stat) => {
      if (error || !stat.isFile()) {
        sendHtml(
          response,
          404,
          errorPage('404 Not Found', `Файл /static/${relativePath} не найден`),
        );
        return;
      }

      const etag = makeEtag(stat);
      const lastModified = stat.mtime.toUTCString();

      response.setHeader('ETag', etag);
      response.setHeader('Last-Modified', lastModified);
      response.setHeader('Cache-Control', `max-age=${Math.floor(CACHE_TTL / 1000)}`);

      const ifNoneMatch = request.headers['if-none-match'];
      if (ifNoneMatch) {
        const expected = normalizeEtag(etag);
        const matches = ifNoneMatch
          .split(',')
          .some((value) => normalizeEtag(value) === expected);
        if (matches) {
          response.writeHead(304, baseHeaders({
            ETag: etag,
            'Last-Modified': lastModified,
            'Cache-Control': `max-age=${Math.floor(CACHE_TTL / 1000)}`,
          }));
          response.end();
          return;
        }
      }

      const ifModifiedSince = request.headers['if-modified-since'];
      if (ifModifiedSince) {
        const since = Date.parse(ifModifiedSince);
        if (Number.isFinite(since) && roundSeconds(stat.mtime) <= since) {
          response.writeHead(304, baseHeaders({
            ETag: etag,
            'Last-Modified': lastModified,
            'Cache-Control': `max-age=${Math.floor(CACHE_TTL / 1000)}`,
          }));
          response.end();
          return;
        }
      }

      response.setHeader('Content-Type', mimeType(target));
      response.setHeader('Content-Length', stat.size);

      if (request.method === 'HEAD') {
        response.end();
        return;
      }

      const stream = fs.createReadStream(target);
      stream.on('error', () => {
        if (!response.headersSent) sendText(response, 500, '500 Internal Server Error\n');
        else response.destroy();
      });
      stream.pipe(response);
    });
  }

  function streamRoute(request, response) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      sendJson(response, 405, { error: 'Method Not Allowed', allowed: ['GET', 'HEAD'] });
      return;
    }

    fs.stat(streamFile, (error, stat) => {
      if (error || !stat.isFile()) {
        sendJson(response, 404, { error: 'Not Found', message: 'Файл для стриминга отсутствует' });
        return;
      }

      response.setHeader('Content-Type', 'application/octet-stream');
      response.setHeader('Content-Disposition', 'attachment; filename="big-file.txt"');
      response.setHeader('Content-Length', stat.size);
      response.setHeader('X-Stream-Bytes', stat.size);

      if (request.method === 'HEAD') {
        response.end();
        return;
      }

      let sent = 0;
      const startedAt = Date.now();
      const stream = fs.createReadStream(streamFile, { highWaterMark: 64 * 1024 });

      stream.on('data', (chunk) => {
        sent += chunk.length;
      });
      stream.on('error', (streamError) => {
        logger.log('STREAM', request.url, 500, streamError.message);
        if (!response.headersSent) {
          sendJson(response, 500, { error: 'Internal Server Error', message: streamError.message });
        } else {
          response.destroy();
        }
      });
      stream.on('end', () => {
        metrics.addStream(sent);
        console.log(
          `[stream] отправлено ${formatBytes(sent)} за ${Date.now() - startedAt} мс`,
        );
      });

      stream.pipe(response);
    });
  }

  async function dataRoute(request, response) {
    if (request.method === 'GET' || request.method === 'HEAD') {
      sendJson(response, 200, { group: GROUP, ...data, cache: cache.stats() });
      return;
    }

    if (request.method === 'POST') {
      let payload;
      try {
        const body = await readBody(request, MAX_BODY_SIZE);
        payload = body.buffer.length === 0 ? {} : JSON.parse(body.buffer.toString('utf8'));
      } catch (error) {
        if (error.code === 'PAYLOAD_TOO_LARGE') {
          sendJson(response, 413, {
            error: 'Payload Too Large',
            limit: formatBytes(error.limit),
          });
          return;
        }
        sendJson(response, 400, { error: 'Invalid JSON', message: error.message });
        return;
      }

      if (Array.isArray(payload.items)) {
        data.items = payload.items.map((item, index) => ({
          id: item.id === undefined ? index + 1 : Number(item.id),
          name: String(item.name || `Студент ${index + 1}`),
          group: item.group ? String(item.group) : GROUP,
        }));
      } else if (payload.add && payload.add.name) {
        const nextId = data.items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
        data.items.push({
          id: nextId,
          name: String(payload.add.name),
          group: payload.add.group ? String(payload.add.group) : GROUP,
        });
      } else if (payload.name) {
        const nextId = data.items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
        data.items.push({ id: nextId, name: String(payload.name), group: GROUP });
      }

      data.version += 1;
      data.updatedAt = timestamp();
      const removed = cache.invalidate();

      sendJson(response, 200, { updated: true, invalidated: removed, group: GROUP, ...data });
      return;
    }

    response.setHeader('Allow', 'GET, HEAD, POST');
    sendJson(response, 405, { error: 'Method Not Allowed', allowed: ['GET', 'HEAD', 'POST'] });
  }

  function routerMiddleware(request, response, next) {
    const { pathname } = parseUrl(request.url);

    if (pathname === '/') {
      const protocol = request.socket.encrypted ? 'https' : 'http';
      sendHtml(
        response,
        200,
        `<!DOCTYPE html>
<html lang="ru">
<head><meta charset="utf-8"><title>Лабораторная работа №20</title></head>
<body>
  <h1>=== ${protocol === 'https' ? 'HTTPS работает!' : 'HTTP-сервер на чистом http'} ===</h1>
  <p>Группа: ${GROUP}</p>
  <p>Протокол: ${protocol}</p>
  <p>Метод: ${request.method}</p>
  <p>URL: ${request.url}</p>
  <h2>Маршруты</h2>
  <ul>
    <li><a href="/static/index.html">/static/index.html</a> — статика</li>
    <li><a href="/stream">/stream</a> — стриминг большого файла</li>
    <li><a href="/api/data">/api/data</a> — данные с кэшем на 60 секунд</li>
    <li><a href="/metrics">/metrics</a> — метрики сервера</li>
    <li><a href="/middleware">/middleware</a> — список middleware</li>
  </ul>
</body>
</html>`,
      );
      return;
    }

    if (pathname === '/health') {
      sendJson(response, 200, {
        status: 'ok',
        group: GROUP,
        https: Boolean(request.socket.encrypted),
        uptime: metrics.snapshot().uptime,
      });
      return;
    }

    if (pathname === '/metrics') {
      sendJson(response, 200, { ...metrics.snapshot(), cache: cache.stats() });
      return;
    }

    if (pathname === '/middleware') {
      sendJson(response, 200, {
        group: GROUP,
        middleware: MIDDLEWARE_NAMES,
        chain: MIDDLEWARE_NAMES.join(' -> '),
        description: 'Каждый middleware получает (req, res, next) и вызывает next()',
      });
      return;
    }

    if (pathname === '/stream') {
      streamRoute(request, response);
      return;
    }

    if (pathname === '/api/data') {
      dataRoute(request, response).catch((error) => {
        if (!response.headersSent) {
          sendJson(response, 500, { error: 'Internal Server Error', message: error.message });
        }
      });
      return;
    }

    if (pathname === '/api/boom') {
      throw new Error('Демонстрационная ошибка в middleware');
    }

    next();
  }

  const middlewares = [
    timerMiddleware,
    metricsMiddleware,
    groupMiddleware,
    traceMiddleware,
    cacheMiddleware,
    staticMiddleware,
    routerMiddleware,
  ];

  function notFound(request, response) {
    sendHtml(
      response,
      404,
      errorPage('404 Not Found', `Путь ${parseUrl(request.url).pathname} не найден`),
    );
  }

  function fail(error, request, response) {
    logger.log(request.method, request.url, 500, `error=${error.message}`);
    if (response.headersSent) {
      response.destroy();
      return;
    }
    sendJson(response, 500, {
      error: 'Internal Server Error',
      message: error.message,
      group: GROUP,
    });
  }

  function handler(request, response) {
    runChain(middlewares, request, response, notFound, fail);
  }

  return { handler, middleware: middlewares, metrics, cache, logger, data, publicDir, streamFile };
}

/** Последовательно выполняет цепочку middleware (req, res, next). */
function runChain(middlewares, request, response, done, onError) {
  let index = 0;

  const next = (error) => {
    if (error) {
      onError(error, request, response);
      return;
    }
    const middleware = middlewares[index];
    index += 1;

    if (!middleware) {
      done(request, response);
      return;
    }

    try {
      const result = middleware(request, response, next);
      if (result && typeof result.then === 'function') {
        result.catch(next);
      }
    } catch (middlewareError) {
      next(middlewareError);
    }
  };

  next();
}

/* ------------------------------------------------------------------ */
/* HTTP- и HTTPS-серверы                                               */
/* ------------------------------------------------------------------ */

const CACHEABLE_PATHS = new Set(['/', '/api/data']);

function attachServerHandlers(server, label, logger) {
  server.on('error', (error) => {
    logger.log('SERVER', label, 500, `error=${error.message}`);
    console.error(`[ERROR] ${label}: ${error.message}`);
  });

  server.on('clientError', (error, socket) => {
    logger.log('CLIENT', label, 400, `error=${error.code || error.message}`);
    if (socket.writable) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    }
  });
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve(server.address().port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port);
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    if (!server || !server.listening) {
      resolve();
      return;
    }
    server.close(() => resolve());
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
  });
}

/**
 * Запускает HTTP- и (опционально) HTTPS-сервер.
 * Возвращает объект с портами, приложением и функцией close().
 */
async function start(options = {}) {
  const publicDir = path.resolve(options.publicDir || PUBLIC_DIR);
  const streamFile = options.streamFile || STREAM_FILE;
  const bigFileSize = options.bigFileSize || BIG_FILE_SIZE;
  const silent = options.silent === true;

  ensureBigFile(streamFile, bigFileSize);

  const logger = options.logger || createLogger({
    file: options.logFile === undefined ? LOG_FILE : options.logFile,
    prefix: `[${GROUP}] `,
    silent,
  });

  const cache = options.cache || new MemoryCache(options.cacheTtl || CACHE_TTL);
  const metrics = options.metrics || new Metrics();
  const app = createApp({ ...options, publicDir, streamFile, logger, cache, metrics });

  const httpServer = http.createServer(app.handler);
  attachServerHandlers(httpServer, 'HTTP', logger);

  const httpPort = await listen(httpServer, options.port === undefined ? DEFAULT_PORT : options.port);

  let httpsServer = null;
  let httpsPort = null;
  const wantHttps = options.https !== false;
  const hasCertificates = fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE);

  if (wantHttps && hasCertificates) {
    const credentials = {
      key: fs.readFileSync(KEY_FILE),
      cert: fs.readFileSync(CERT_FILE),
    };
    httpsServer = https.createServer(credentials, app.handler);
    attachServerHandlers(httpsServer, 'HTTPS', logger);
    httpsPort = await listen(
      httpsServer,
      options.httpsPort === undefined ? DEFAULT_HTTPS_PORT : options.httpsPort,
    );
  } else if (wantHttps && !hasCertificates) {
    console.warn(`[WARN] Сертификаты не найдены в ${CERT_DIR} — HTTPS-сервер не запущен`);
  }

  const instance = {
    app,
    httpServer,
    httpsServer,
    port: httpPort,
    httpsPort,
    logger,
    metrics,
    cache,
    publicDir,
    streamFile,
    async close() {
      await Promise.all([closeServer(httpServer), closeServer(httpsServer)]);
    },
  };

  if (!silent) {
    console.log(`=== HTTP-сервер с middleware (группа ${GROUP}) ===`);
    console.log(`[INFO] HTTP-сервер запущен на порту ${httpPort}`);
    if (httpsPort !== null) {
      console.log(`[INFO] HTTPS-сервер запущен на порту ${httpsPort}`);
    }
    console.log(`[INFO] Группа: ${GROUP}`);
    console.log(`[INFO] Статика: ${publicDir}`);
    console.log(`[INFO] Стриминг: ${streamFile} (${formatBytes(fs.statSync(streamFile).size)})`);
    console.log(`[INFO] Кэш GET-запросов: ${Math.floor(cache.ttl / 1000)} секунд`);
    console.log(`[INFO] Журнал: ${options.log === undefined ? LOG_FILE : options.log}`);
    console.log('[INFO] Ctrl+C — корректное завершение');
  }

  return instance;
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

  return start(options).then((instance) => new Promise((resolve) => {
    let stopping = false;

    const stop = async (signal) => {
      if (stopping) return;
      stopping = true;
      console.log(`\n[INFO] Получен ${signal}, завершаем работу...`);

      await instance.close();

      const snapshot = instance.metrics.snapshot();
      console.log(
        `[INFO] Всего запросов: ${snapshot.total}; ` +
        `по методам: ${JSON.stringify(snapshot.byMethod)}; ` +
        `по статусам: ${JSON.stringify(snapshot.byStatus)}`,
      );
      console.log(`[INFO] Стриминг: ${snapshot.stream.requests} запросов, ${snapshot.stream.human}`);
      console.log(`[INFO] Журнал сохранён: ${options.log}`);
      console.log('[INFO] Серверы остановлены корректно');
      resolve(0);
    };

    process.once('SIGINT', () => { stop('SIGINT'); });
    process.once('SIGTERM', () => { stop('SIGTERM'); });
  }));
}

module.exports = {
  MIDDLEWARE_NAMES,
  CACHEABLE_PATHS,
  DEFAULT_PORT,
  DEFAULT_HTTPS_PORT,
  CACHE_TTL,
  BIG_FILE_SIZE,
  PUBLIC_DIR,
  LOG_FILE,
  STREAM_FILE,
  CERT_FILE,
  KEY_FILE,
  USAGE,
  MemoryCache,
  Metrics,
  parseArgs,
  ensureBigFile,
  makeEtag,
  normalizeEtag,
  isInside,
  isTraversal,
  createApp,
  runChain,
  start,
  run,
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
