'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { start } = require('../task4/rest-server');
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

test('GET /api/students возвращает список студентов', async () => {
  const response = await fetch(`${base}/api/students`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.length, 3);
  assert.equal(data[0].group, GROUP);
});

test('GET /api/students?group фильтрует по группе', async () => {
  const response = await fetch(`${base}/api/students?group=${encodeURIComponent(GROUP)}`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.length, 2);
  assert.ok(data.every((student) => student.group === GROUP));
});

test('GET /api/students/:id возвращает одного студента', async () => {
  const response = await fetch(`${base}/api/students/1`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.id, 1);
  assert.equal(data.name, 'Иван');
});

test('GET /api/students/:id с неизвестным id отвечает 404', async () => {
  const response = await fetch(`${base}/api/students/999`);
  const data = await response.json();

  assert.equal(response.status, 404);
  assert.equal(data.error, 'Not Found');
});

test('POST /api/students создаёт студента и отдаёт Location', async () => {
  const response = await fetch(`${base}/api/students`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Петр', group: GROUP }),
  });
  const data = await response.json();

  assert.equal(response.status, 201);
  assert.equal(data.name, 'Петр');
  assert.equal(data.group, GROUP);
  assert.equal(response.headers.get('location'), `/api/students/${data.id}`);
});

test('POST /api/students без name отвечает 400', async () => {
  const response = await fetch(`${base}/api/students`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ group: GROUP }),
  });
  const data = await response.json();

  assert.equal(response.status, 400);
  assert.match(data.message, /name/);
});

test('PUT /api/students/:id обновляет студента', async () => {
  const response = await fetch(`${base}/api/students/1`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Иван Иванов' }),
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.name, 'Иван Иванов');
  assert.equal(data.group, GROUP);
});

test('DELETE /api/students/:id удаляет студента', async () => {
  const response = await fetch(`${base}/api/students/3`, { method: 'DELETE' });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data, { deleted: true, id: 3 });

  const check = await fetch(`${base}/api/students/3`);
  assert.equal(check.status, 404);
});

test('PATCH /api/students/:id отвечает 405 и перечисляет методы', async () => {
  const response = await fetch(`${base}/api/students/1`, { method: 'PATCH' });
  const data = await response.json();

  assert.equal(response.status, 405);
  assert.equal(data.error, 'Method Not Allowed');
  assert.deepEqual(data.allowed, ['GET', 'PUT', 'DELETE']);
});

test('GET /search поддерживает q и limit', async () => {
  const response = await fetch(`${base}/search?q=${encodeURIComponent('Ив')}&limit=1`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.query, 'Ив');
  assert.equal(data.limit, 1);
  assert.equal(data.results.length, 1);
  assert.match(data.results[0].name, /Ив/);
});

test('GET /users/:userId/posts/:postId разбирает несколько параметров', async () => {
  const response = await fetch(`${base}/users/7/posts/42`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.userId, 7);
  assert.equal(data.postId, 42);
  assert.match(data.post.title, /#42/);
});

test('неизвестный путь в REST API отвечает 404 JSON', async () => {
  const response = await fetch(`${base}/api/unknown`);
  const data = await response.json();

  assert.equal(response.status, 404);
  assert.equal(data.path, '/api/unknown');
});

test('журнал REST API содержит префикс группы', async () => {
  await fetch(`${base}/api/students`);
  await new Promise((resolve) => setTimeout(resolve, 50));

  const line = instance.logger.lines.find((item) => item.includes(`[${GROUP}] GET /api/students 200`));
  assert.ok(line, `ожидалась строка с префиксом группы: ${instance.logger.lines.join(' | ')}`);
});
