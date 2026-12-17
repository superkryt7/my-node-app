'use strict';

const WebSocket = require('ws');
const { getConfig } = require('../../src/config');
const { startServer } = require('../../src/server');
const { createTestContext } = require('../helpers/db');
const { createFakeLogger } = require('../helpers/fakes');

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function jsonRequest(baseUrl, path, options = {}) {
  const response = await fetch(baseUrl + path, {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let body = text;
  try {
    body = JSON.parse(text);
  } catch (error) {
    // оставляем текст
  }
  return { status: response.status, headers: response.headers, body };
}

function waitForWsMessage(socket, predicate, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('Таймаут ожидания сообщения WebSocket'));
    }, timeout);
    function onMessage(raw) {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch (error) {
        return;
      }
      if (!predicate || predicate(message)) {
        clearTimeout(timer);
        socket.off('message', onMessage);
        resolve(message);
      }
    }
    socket.on('message', onMessage);
  });
}

describe('E2E: запуск сервера, HTTP API и WebSocket', () => {
  let context;
  let instance;
  let baseUrl;
  let logger;

  beforeAll(async () => {
    context = await createTestContext('e2e');
    logger = createFakeLogger();
    const config = getConfig({
      port: 0,
      wsPort: 0,
      uploadsDir: require('path').join(require('os').tmpdir(), 'lab24-test-uploads'),
      rateLimit: { max: 10000, windowMs: 60000 },
      uri: context.uri,
      mongo: { database: context.dbName, user: '', password: '', authSource: '', replicaSet: '' },
    });
    instance = await startServer({ config, logger });
    baseUrl = `http://127.0.0.1:${instance.port}`;
  });

  afterAll(async () => {
    if (instance) {
      try {
        await instance.stop();
      } catch (error) {
        // сервер уже остановлен в тесте
      }
    }
    if (context) await context.cleanup();
  });

  test('сервер стартует: логи, health, ready, metrics и swagger', async () => {
    expect(instance.port).toBeGreaterThan(0);
    expect(instance.notificationServer.port).toBeGreaterThan(0);
    expect(logger.info).toHaveBeenCalledWith('[INFO] MongoDB подключена');
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('[INFO] Koa-сервер на порту'));
    expect(logger.info).toHaveBeenCalledWith('[INFO] Группа: 478');
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('[WS] WebSocket-сервер запущен'));

    const health = await jsonRequest(baseUrl, '/health');
    expect(health.status).toBe(200);
    expect(health.headers.get('x-group')).toBe('478');
    expect(health.body).toMatchObject({ status: 'ok', db: 'connected', group: '478' });

    const ready = await jsonRequest(baseUrl, '/ready');
    expect(ready.status).toBe(200);

    const metrics = await jsonRequest(baseUrl, '/metrics');
    expect(metrics.status).toBe(200);
    expect(metrics.body).toContain('http_requests_total');

    const docs = await jsonRequest(baseUrl, '/api-docs.json');
    expect(docs.status).toBe(200);
    expect(docs.body.openapi).toBe('3.0.3');
  });

  test('полный HTTP-цикл: регистрация, создание, обновление, статистика, удаление', async () => {
    const registered = await jsonRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'E2E Пользователь',
        email: 'e2e.user@student.example',
        password: 'E2ePass478!',
        group_name: '478',
        course: 2,
        age: 20,
      },
    });
    expect(registered.status).toBe(201);
    expect(registered.body.accessToken).toEqual(expect.any(String));
    const token = registered.body.accessToken;
    const userId = registered.body.data._id;

    const duplicate = await jsonRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Дубликат', email: 'e2e.user@student.example', password: 'E2ePass478!' },
    });
    expect(duplicate.status).toBe(409);

    const created = await jsonRequest(baseUrl, '/api/users', {
      method: 'POST',
      token,
      body: { name: 'Второй E2E', email: 'e2e.second@student.example', group_name: '479', age: 22 },
    });
    expect(created.status).toBe(201);

    const list = await jsonRequest(baseUrl, '/api/users?group_name=478&sort=-age');
    expect(list.status).toBe(200);
    expect(list.body.pagination.total).toBe(1);
    expect(list.body.data[0].email).toBe('e2e.user@student.example');

    const updated = await jsonRequest(baseUrl, `/api/users/${userId}`, {
      method: 'PUT',
      token,
      body: { course: 3, name: 'E2E Обновлённый' },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ name: 'E2E Обновлённый', course: 3 });

    const stats = await jsonRequest(baseUrl, '/api/users/stats');
    expect(stats.status).toBe(200);
    expect(stats.body.total).toBe(2);
    expect(stats.body.byGroup).toEqual({ 478: 1, 479: 1 });

    const csv = await jsonRequest(baseUrl, '/api/users/export');
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(csv.body).toContain('e2e.user@student.example');

    const deleted = await jsonRequest(baseUrl, `/api/users/${userId}`, { method: 'DELETE', token });
    expect(deleted.status).toBe(200);
    const missing = await jsonRequest(baseUrl, `/api/users/${userId}`);
    expect(missing.status).toBe(404);
  });

  test('WebSocket получает уведомления Change Stream при работе через HTTP API', async () => {
    const socket = new WebSocket(`ws://127.0.0.1:${instance.notificationServer.port}`);
    try {
      const welcome = await waitForWsMessage(socket, (message) => message.type === 'connected');
      expect(welcome).toMatchObject({ type: 'connected', group: '478' });

      const createdPromise = waitForWsMessage(
        socket,
        (message) => message.type === 'user.created' && message.data.email === 'ws.e2e@student.example',
      );
      const registered = await jsonRequest(baseUrl, '/api/auth/register', {
        method: 'POST',
        body: { name: 'WS E2E', email: 'ws.e2e@student.example', password: 'WsE2e478!', group_name: '478' },
      });
      expect(registered.status).toBe(201);
      const createdEvent = await createdPromise;
      expect(createdEvent).toMatchObject({
        type: 'user.created',
        group: '478',
        data: { _id: registered.body.data._id, email: 'ws.e2e@student.example' },
      });
      expect(createdEvent.data.passwordHash).toBeUndefined();

      const updatedPromise = waitForWsMessage(
        socket,
        (message) => message.type === 'user.updated' && message.data._id === registered.body.data._id,
      );
      const updated = await jsonRequest(baseUrl, `/api/users/${registered.body.data._id}`, {
        method: 'PUT',
        token: registered.body.accessToken,
        body: { age: 23 },
      });
      expect(updated.status).toBe(200);
      const updatedEvent = await updatedPromise;
      expect(updatedEvent.data.age).toBe(23);

      const deletedPromise = waitForWsMessage(
        socket,
        (message) => message.type === 'user.deleted' && message.data._id === registered.body.data._id,
      );
      const deleted = await jsonRequest(baseUrl, `/api/users/${registered.body.data._id}`, {
        method: 'DELETE',
        token: registered.body.accessToken,
      });
      expect(deleted.status).toBe(200);
      const deletedEvent = await deletedPromise;
      expect(deletedEvent).toMatchObject({ type: 'user.deleted', data: { _id: registered.body.data._id } });
      await sleep(100);
    } finally {
      socket.close();
    }
  });

  test('graceful stop останавливает HTTP, WebSocket и MongoDB-клиент', async () => {
    const stoppable = instance;
    await stoppable.stop();
    instance = null;
    expect(logger.info).toHaveBeenCalledWith('[INFO] Сервер остановлен');
    await expect(fetch(`${baseUrl}/health`)).rejects.toThrow();
    await stoppable.stop();
  });
});
