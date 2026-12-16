'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');

const {
  GROUP,
  GROUP_NUMBER,
  STUDENT,
  timestamp,
  plural,
  formatBytes,
  parseUrl,
  mimeType,
  headerValue,
  baseHeaders,
  htmlPage,
  readBody,
} = require('../lib/common');

test('timestamp возвращает локальное время в формате YYYY-MM-DD HH:MM:SS', () => {
  const value = timestamp(new Date(2026, 0, 15, 14, 30, 25));
  assert.equal(value, '2026-01-15 14:30:25');
  assert.match(timestamp(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
});

test('plural правильно склоняет существительные', () => {
  assert.equal(plural(1, 'запрос', 'запроса', 'запросов'), 'запрос');
  assert.equal(plural(2, 'запрос', 'запроса', 'запросов'), 'запроса');
  assert.equal(plural(5, 'запрос', 'запроса', 'запросов'), 'запросов');
  assert.equal(plural(11, 'запрос', 'запроса', 'запросов'), 'запросов');
  assert.equal(plural(21, 'запрос', 'запроса', 'запросов'), 'запрос');
});

test('formatBytes переводит байты в KB и MB', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
});

test('parseUrl разделяет путь и query и декодирует значения', () => {
  const parsed = parseUrl('/search?q=%D0%98%D0%B2%D0%B0%D0%BD&limit=10');
  assert.equal(parsed.pathname, '/search');
  assert.deepEqual(parsed.query, { q: 'Иван', limit: '10' });
});

test('parseUrl не нормализует путь, чтобы работала защита от traversal', () => {
  const parsed = parseUrl('/static/%2e%2e%2fsecret.txt');
  assert.equal(parsed.pathname, '/static/../secret.txt');
});

test('mimeType определяет тип по расширению', () => {
  assert.equal(mimeType('index.html'), 'text/html; charset=utf-8');
  assert.equal(mimeType('style.css'), 'text/css; charset=utf-8');
  assert.equal(mimeType('data.json'), 'application/json; charset=utf-8');
  assert.equal(mimeType('file.unknown'), 'application/octet-stream');
});

test('headerValue не содержит символов за пределами latin1', () => {
  const value = headerValue(GROUP);
  assert.ok([...value].every((char) => char.charCodeAt(0) <= 0xff));
  assert.equal(Buffer.from(value, 'latin1').toString('utf8'), GROUP);
});

test('baseHeaders добавляет X-Group и X-Powered-By', () => {
  const headers = baseHeaders({ 'Cache-Control': 'no-cache' });
  assert.equal(headers['X-Powered-By'], 'Node.js');
  assert.equal(Buffer.from(headers['X-Group'], 'latin1').toString('utf8'), GROUP);
  assert.equal(headers['Cache-Control'], 'no-cache');
});

test('htmlPage экранирует данные в список определений', () => {
  const html = htmlPage('Заголовок', [
    ['Группа', GROUP],
    ['Номер группы', GROUP_NUMBER],
    ['Студент', STUDENT],
  ]);
  assert.match(html, /<h1>Заголовок<\/h1>/);
  assert.match(html, new RegExp(GROUP));
  assert.match(html, new RegExp(GROUP_NUMBER));
  assert.match(html, /<dl>/);
});

test('readBody собирает тело из нескольких чанков', async () => {
  const request = new PassThrough();
  const pending = readBody(request, 1024);
  request.write(Buffer.from('Hello, '));
  request.write(Buffer.from('world!'));
  request.end();

  const body = await pending;
  assert.equal(body.buffer.toString('utf8'), 'Hello, world!');
  assert.equal(body.size, 13);
});

test('readBody отклоняет тело больше лимита', async () => {
  const request = new PassThrough();
  const pending = readBody(request, 8);
  request.write(Buffer.from('123456789'));

  await assert.rejects(pending, (error) => {
    assert.equal(error.code, 'PAYLOAD_TOO_LARGE');
    assert.equal(error.statusCode, 413);
    return true;
  });
});
