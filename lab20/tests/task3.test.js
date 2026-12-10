'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { start } = require('../task3/body-server');
const { GROUP, MAX_BODY_SIZE } = require('../lib/common');

let instance;
let base;

test.before(async () => {
  instance = await start({ port: 0, logFile: null, silent: true });
  base = `http://127.0.0.1:${instance.port}`;
});

test.after(async () => {
  if (!instance) return;
  if (instance.server.closeAllConnections) instance.server.closeAllConnections();
  await new Promise((resolve) => instance.server.close(resolve));
});

test('POST /echo с JSON добавляет поле group', async () => {
  const response = await fetch(`${base}/echo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Hello' }),
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data, { message: 'Hello', group: GROUP });
});

test('POST /echo с text/plain возвращает тело как есть', async () => {
  const response = await fetch(`${base}/echo`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: 'Hello, world!',
  });
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.equal(body, 'Hello, world!');
});

test('POST /echo с form-urlencoded парсит данные', async () => {
  const response = await fetch(`${base}/echo`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'name=Иван&group=ББМО-01-23',
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data, { name: 'Иван', group: GROUP });
});

test('POST /echo с octet-stream возвращает те же байты', async () => {
  const payload = Buffer.from([0, 1, 2, 3, 254, 255]);
  const response = await fetch(`${base}/echo`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: payload,
  });
  const body = Buffer.from(await response.arrayBuffer());

  assert.equal(response.status, 200);
  assert.deepEqual(body, payload);
});

test('POST /form разбирает form-data в объект', async () => {
  const response = await fetch(`${base}/form`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'name=Иван&group=ББМО-01-23',
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data, { name: 'Иван', group: GROUP });
});

test('POST /echo с некорректным JSON отвечает 400', async () => {
  const response = await fetch(`${base}/echo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{ bad json',
  });
  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(data.error, 'Invalid JSON');
});

test('тело больше 1 МБ отклоняется с 413 Payload Too Large', async () => {
  const tooLarge = 'x'.repeat(MAX_BODY_SIZE + 1);
  const response = await fetch(`${base}/echo`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: tooLarge,
  });
  const data = await response.json();

  assert.equal(response.status, 413);
  assert.equal(data.error, 'Payload Too Large');
});

test('GET /echo отвечает 405 Method Not Allowed', async () => {
  const response = await fetch(`${base}/echo`);
  const data = await response.json();

  assert.equal(response.status, 405);
  assert.equal(data.error, 'Method Not Allowed');
});

test('журнал содержит размер тела запроса', async () => {
  await fetch(`${base}/echo`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: 'size',
  });
  await new Promise((resolve) => setTimeout(resolve, 50));

  const line = instance.logger.lines.find((item) => item.includes('POST /echo 200 body='));
  assert.ok(line, `ожидалась строка с размером тела: ${instance.logger.lines.join(' | ')}`);
});
