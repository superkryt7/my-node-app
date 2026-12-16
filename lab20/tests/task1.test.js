'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { start } = require('../task1/http-server');
const { GROUP, STUDENT } = require('../lib/common');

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

test('GET / отдаёт HTML с информацией о группе', async () => {
  const response = await fetch(`${base}/`);
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(body, /Лабораторная работа №20/);
  assert.match(body, new RegExp(GROUP));
  assert.match(body, /Метод<\/dt><dd>GET/);
  assert.match(body, /URL<\/dt><dd>\//);
});

test('GET /about отдаёт информацию о студенте', async () => {
  const response = await fetch(`${base}/about`);
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(body, /О студенте/);
  assert.match(body, new RegExp(GROUP));
  assert.match(body, new RegExp(STUDENT));
});

test('неизвестный путь отдаёт 404 с HTML-страницей', async () => {
  const response = await fetch(`${base}/unknown`);
  const body = await response.text();

  assert.equal(response.status, 404);
  assert.match(body, /404 Not Found/);
  assert.match(body, /\/unknown/);
});

test('GET /health отдаёт JSON со статусом', async () => {
  const response = await fetch(`${base}/health`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.status, 'ok');
  assert.equal(data.group, GROUP);
});

test('неподдерживаемый метод отвечает 405', async () => {
  const response = await fetch(`${base}/`, { method: 'POST' });

  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
});

test('все запросы попадают в журнал с методом, URL и статусом', async () => {
  await fetch(`${base}/about`);
  await new Promise((resolve) => setTimeout(resolve, 50));

  const line = instance.logger.lines.find((item) => item.includes('GET /about 200'));
  assert.ok(line, `ожидалась строка журнала, получено: ${instance.logger.lines.join(' | ')}`);
  assert.match(line, /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\]/);
});
