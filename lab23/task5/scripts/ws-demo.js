'use strict';

/**
 * Демонстрационный WebSocket-клиент: подключается к серверу ЛР23,
 * получает приветствие и события Change Stream при CRUD-операциях.
 *
 * Запуск: node lab23/task5/scripts/ws-demo.js
 */

const WebSocket = require('ws');
const { getAppConfig } = require('../../lib/config');

const config = getAppConfig();
const base = `http://localhost:${config.port}`;
const wsUrl = `ws://localhost:${config.wsPort}`;
const STUDENT_NAME = 'WebSocket Студент';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(method, path, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const response = await fetch(base + path, init);
  const text = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    parsed = text;
  }
  console.log(`> ${method} ${path} → HTTP ${response.status}`);
  return { status: response.status, body: parsed };
}

function printMessage(parsed) {
  if (parsed.type === 'welcome') {
    console.log(`[WS] Подключен: сервис=${parsed.service}, группа=${parsed.group}, БД=${parsed.database}`);
    return;
  }
  if (parsed.operationType === 'insert') {
    const document = parsed.document || {};
    console.log(`[WS] insert: { name: "${document.name}", _id: ${parsed.documentId} }`);
    return;
  }
  if (parsed.operationType === 'update') {
    const grade = parsed.updatedFields ? parsed.updatedFields.grade : undefined;
    console.log(`[WS] update: { _id: ${parsed.documentId}, grade: ${grade} }`);
    return;
  }
  if (parsed.operationType === 'delete') {
    console.log(`[WS] delete: { _id: ${parsed.documentId} }`);
    return;
  }
  console.log(`[WS] ${JSON.stringify(parsed)}`);
}

async function waitForMessage(messages, predicate, options = {}) {
  const { timeout = 6000, interval = 50 } = options;
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const found = messages.find(predicate);
    if (found) return found;
    await sleep(interval);
  }
  throw new Error('Событие WebSocket не получено за отведённое время');
}

async function main() {
  const messages = [];
  const ws = new WebSocket(wsUrl);

  ws.on('message', (data) => {
    const parsed = JSON.parse(data.toString());
    messages.push(parsed);
    printMessage(parsed);
  });

  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  await waitForMessage(messages, (item) => item.type === 'welcome');

  const created = await request('POST', '/api/students', {
    name: STUDENT_NAME,
    group_name: '478',
    course: 2,
    grade: 4.4,
    email: `ws.${Date.now()}@student.example`,
  });
  if (created.status !== 201) throw new Error(`Не удалось создать студента: ${created.status}`);
  const id = created.body.data._id;
  await waitForMessage(messages, (item) => item.operationType === 'insert' && item.documentId === id);

  await request('PUT', `/api/students/${id}`, { grade: 5 });
  await waitForMessage(messages, (item) => item.operationType === 'update' && item.documentId === id);

  await request('DELETE', `/api/students/${id}`);
  await waitForMessage(messages, (item) => item.operationType === 'delete' && item.documentId === id);

  console.log('✔ Все события Change Stream доставлены по WebSocket');
  ws.close();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { request, printMessage, waitForMessage, main };
