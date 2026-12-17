'use strict';

const WebSocket = require('ws');

const apiBase = process.env.LAB24_API_URL || 'http://localhost:3000';
const wsUrl = process.env.LAB24_WS_URL || `ws://localhost:${process.env.WS_PORT || 3001}`;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function apiRequest(method, url, body, token) {
  const headers = {};
  if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(apiBase + url, {
    method,
    headers,
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    parsed = text;
  }
  if (!response.ok) {
    throw new Error(`${method} ${url} -> HTTP ${response.status}: ${text}`);
  }
  return parsed;
}

async function main() {
  const stamp = Date.now();
  const targetEmail = `ws.demo.${stamp}@student.example`;
  let targetId = null;
  let started = false;
  const expected = ['user.created', 'user.updated', 'user.deleted'];
  const received = new Set();
  let finished = false;

  console.log(`[WS-DEMO] Подключение к ${wsUrl}`);
  const socket = new WebSocket(wsUrl);

  const timer = setTimeout(() => {
    console.error('[WS-DEMO] Таймаут ожидания уведомлений');
    finish(1);
  }, 20000);

  function finish(code) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    try {
      socket.close();
    } catch (error) {
      // ignore
    }
    setTimeout(() => process.exit(code), 150);
  }

  async function triggerEvents() {
    if (started) return;
    started = true;
    try {
      const registered = await apiRequest('POST', '/api/auth/register', {
        name: 'WebSocket Демо',
        email: targetEmail,
        password: 'WsDemo478!',
        group_name: '478',
        course: 2,
        age: 21,
      });
      targetId = registered.data._id;
      console.log(`[WS-DEMO] POST /api/auth/register -> создан пользователь ${targetId} (${targetEmail})`);
      await sleep(350);
      await apiRequest('PUT', `/api/users/${targetId}`, { course: 3, age: 22 }, registered.accessToken);
      console.log(`[WS-DEMO] PUT /api/users/${targetId} -> обновлён курс и возраст`);
      await sleep(350);
      await apiRequest('DELETE', `/api/users/${targetId}`, null, registered.accessToken);
      console.log(`[WS-DEMO] DELETE /api/users/${targetId} -> soft delete`);
      await sleep(800);
      const missing = expected.filter((type) => !received.has(type));
      if (missing.length > 0) {
        console.error(`[WS-DEMO] Не получены уведомления: ${missing.join(', ')}`);
        finish(1);
      }
    } catch (error) {
      console.error('[WS-DEMO] Ошибка сценария:', error.message);
      finish(1);
    }
  }

  socket.on('open', () => {
    console.log(`[WS-DEMO] Соединение установлено: ${wsUrl}`);
  });

  socket.on('message', (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch (error) {
      console.log(`[WS-NOTIFY] ${raw.toString()}`);
      return;
    }
    console.log(`[WS-NOTIFY] ${message.type}: ${JSON.stringify(message)}`);
    if (message.type === 'connected') {
      triggerEvents();
      return;
    }
    const matchesTarget =
      message.data && (message.data.email === targetEmail || (targetId && message.data._id === targetId));
    if (expected.includes(message.type) && matchesTarget) {
      received.add(message.type);
      if (expected.every((type) => received.has(type))) {
        console.log('[WS-DEMO] Все уведомления Change Stream получены: user.created, user.updated, user.deleted');
        finish(0);
      }
    }
  });

  socket.on('error', (error) => {
    console.error('[WS-DEMO] Ошибка WebSocket:', error.message);
    finish(1);
  });

  socket.on('close', () => {
    if (!finished) {
      console.log('[WS-DEMO] Соединение закрыто');
    }
  });
}

main().catch((error) => {
  console.error('[WS-DEMO] Критическая ошибка:', error.message);
  process.exit(1);
});
