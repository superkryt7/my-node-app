'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { start } = require('../task2/headers-server');
const { GROUP } = require('../lib/common');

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

test('GET /headers возвращает все входящие заголовки', async () => {
  const response = await fetch(`${base}/headers`, {
    headers: { 'user-agent': 'lab20-test/1.0', accept: 'application/json' },
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.method, 'GET');
  assert.equal(data.url, '/headers');
  assert.equal(data.httpVersion, '1.1');
  assert.equal(data.headers['user-agent'], 'lab20-test/1.0');
  assert.equal(data.headers.accept, 'application/json');
  assert.ok(data.headers.host);
});

test('все ключи входящих заголовков в нижнем регистре', async () => {
  const response = await fetch(`${base}/headers`, {
    headers: { 'X-Test-Header': 'value' },
  });
  const data = await response.json();

  assert.equal(data.headers['x-test-header'], 'value');
  assert.ok(Object.keys(data.headers).every((key) => key === key.toLowerCase()));
});

test('GET /headers/set устанавливает кастомные заголовки', async () => {
  const response = await fetch(`${base}/headers/set`);
  await response.text();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-powered-by'), 'Node.js');
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.equal(
    Buffer.from(response.headers.get('x-group'), 'latin1').toString('utf8'),
    GROUP,
  );
  assert.equal(response.headers.get('x-remove-me'), null);
});

test('GET /headers/check проверяет наличие заголовков', async () => {
  const response = await fetch(`${base}/headers/check`);
  const data = await response.json();

  assert.equal(data.hasContentType, true);
  assert.equal(data.hasXGroup, true);
  assert.equal(data.hasUnknown, false);
  assert.equal(data.xGroupValue, GROUP);
  assert.equal(data.hasXRemoveMeBeforeRemove, true);
  assert.equal(data.hasXRemoveMeAfterRemove, false);
});

test('HEAD /headers/set отдаёт заголовки без тела', async () => {
  const response = await fetch(`${base}/headers/set`, { method: 'HEAD' });
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.equal(body, '');
  assert.equal(response.headers.get('x-powered-by'), 'Node.js');
  assert.equal(response.headers.get('cache-control'), 'no-cache');
});

test('неподдерживаемый метод отвечает 405 JSON', async () => {
  const response = await fetch(`${base}/headers`, { method: 'POST' });
  const data = await response.json();

  assert.equal(response.status, 405);
  assert.deepEqual(data.allowed, ['GET', 'HEAD']);
});
