'use strict';

/**
 * Лабораторная работа №20. Общие данные и вспомогательные функции
 * для HTTP-серверов на чистом модуле `http`.
 */

const fs = require('fs');
const path = require('path');

/** Номер группы, используемый в ответах серверов. */
const GROUP = '478';

/** Номер группы студента. */
const GROUP_NUMBER = '478';

/** ФИО студента. */
const STUDENT = 'Супринович Владислав Вадимович';

const LAB = 20;

/** Ограничение размера тела запроса — 1 МБ. */
const MAX_BODY_SIZE = 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bin': 'application/octet-stream',
};

const pad = (value) => String(value).padStart(2, '0');

/** Локальное время в формате YYYY-MM-DD HH:MM:SS. */
function timestamp(date = new Date()) {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** Склонение: 1 запрос, 2 запроса, 5 запросов. */
function plural(count, one, few, many) {
  const n = Math.abs(count) % 100;
  const d = n % 10;
  if (n > 10 && n < 20) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
}

/** Размер в байтах в человекочитаемом виде. */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch (_) {
    return value;
  }
}

/**
 * Разбирает request.url на путь и query-параметры.
 *
 * Путь декодируется, но не нормализуется: иначе `../` исчез бы ещё до
 * проверки защиты от path traversal.
 */
function parseUrl(requestUrl = '/') {
  const raw = String(requestUrl || '/');
  const question = raw.indexOf('?');
  const rawPath = question === -1 ? raw : raw.slice(0, question);
  const rawQuery = question === -1 ? '' : raw.slice(question + 1);

  const query = {};
  for (const [key, value] of new URLSearchParams(rawQuery)) {
    query[key] = value;
  }

  return { pathname: safeDecode(rawPath), query, rawPath, rawQuery };
}

/** MIME-тип по расширению файла. */
function mimeType(filePath) {
  return MIME_TYPES[path.extname(String(filePath)).toLowerCase()] ||
    'application/octet-stream';
}

/**
 * Приводит значение заголовка к latin1: Node.js не разрешает символы
 * за пределами latin1, а группа записана кириллицей. На провод при этом
 * попадают правильные UTF-8 байты, которые читает curl.
 */
function headerValue(value) {
  return Buffer.from(String(value), 'utf8').toString('latin1');
}

/** Заголовки, которые добавляются к каждому ответу. */
function baseHeaders(extra = {}) {
  return {
    'X-Powered-By': 'Node.js',
    'X-Group': headerValue(GROUP),
    ...extra,
  };
}

/** Отправляет ответ, не забывая Content-Length. */
function send(response, status, body, options = {}) {
  if (response.headersSent) return;
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  const headers = baseHeaders(options.headers || {});

  if (options.contentType) headers['Content-Type'] = options.contentType;
  headers['Content-Length'] = buffer.length;

  response.writeHead(status, headers);
  response.end(buffer);
}

function sendHtml(response, status, html, headers = {}) {
  send(response, status, html, {
    contentType: 'text/html; charset=utf-8',
    headers,
  });
}

function sendJson(response, status, data, headers = {}) {
  send(response, status, `${JSON.stringify(data, null, 2)}\n`, {
    contentType: 'application/json; charset=utf-8',
    headers,
  });
}

function sendText(response, status, text, headers = {}) {
  send(response, status, text, { contentType: 'text/plain; charset=utf-8', headers });
}

/** Ошибка превышения размера тела. */
function payloadTooLarge(limit = MAX_BODY_SIZE) {
  const error = new Error('Payload Too Large');
  error.code = 'PAYLOAD_TOO_LARGE';
  error.statusCode = 413;
  error.limit = limit;
  return error;
}

/**
 * Читает тело запроса кусками. Тело — Readable Stream, поэтому данные
 * накапливаются через события data/end, а не читаются одним вызовом.
 */
function readBody(request, limit = MAX_BODY_SIZE) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;

    const fail = (error) => {
      if (failed) return;
      failed = true;
      reject(error);
    };

    request.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) {
        fail(payloadTooLarge(limit));
        return;
      }
      chunks.push(chunk);
    });

    request.on('end', () => {
      if (failed) return;
      resolve({ buffer: Buffer.concat(chunks), size });
    });

    request.on('error', fail);
  });
}

/**
 * Простой журнал запросов: пишет строку в консоль и, если указан file,
 * дописывает её в файл.
 */
function createLogger(options = {}) {
  const { file = null, prefix = '', silent = false } = options;
  const lines = [];

  if (file) fs.mkdirSync(path.dirname(file), { recursive: true });

  return {
    lines,
    log(method, url, status, extra = '') {
      const suffix = extra ? ` ${extra}` : '';
      const line = `[${timestamp()}] ${prefix}${method} ${url} ${status}${suffix}`;
      lines.push(line);
      if (!silent) console.log(line);
      if (file) fs.appendFileSync(file, `${line}\n`, 'utf8');
      return line;
    },
  };
}

/** HTML-страница с заголовком и списком строк. */
function htmlPage(title, rows, options = {}) {
  const body = rows
    .map(([key, value]) => `<dt>${key}</dt><dd>${value}</dd>`)
    .join('\n      ');

  return `<!DOCTYPE html>
<html lang="ru">
<head><meta charset="utf-8"><title>${title}</title></head>
<body>
  <h1>${options.heading || title}</h1>
  <dl>
      ${body}
  </dl>
  ${options.footer || ''}
</body>
</html>`;
}

module.exports = {
  GROUP,
  GROUP_NUMBER,
  STUDENT,
  LAB,
  MAX_BODY_SIZE,
  MIME_TYPES,
  timestamp,
  plural,
  formatBytes,
  parseUrl,
  mimeType,
  headerValue,
  baseHeaders,
  send,
  sendHtml,
  sendJson,
  sendText,
  payloadTooLarge,
  readBody,
  createLogger,
  htmlPage,
};
