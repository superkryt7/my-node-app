'use strict';

const WebSocket = require('ws');
const { ObjectId } = require('mongodb');
const { createTestContext } = require('../helpers/db');
const { createFakeLogger } = require('../helpers/fakes');
const { startNotificationServer, WS_GROUP } = require('../../src/websocket');

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function connectWs(url) {
  const socket = new WebSocket(url);
  const queue = [];
  const waiters = [];
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (waiters.length > 0) waiters.shift()(message);
    else queue.push(message);
  });
  return {
    socket,
    next(timeout = 5000) {
      if (queue.length > 0) return Promise.resolve(queue.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Таймаут ожидания WebSocket-сообщения')), timeout);
        waiters.push((message) => {
          clearTimeout(timer);
          resolve(message);
        });
      });
    },
    pending() {
      return queue.length;
    },
    close() {
      return new Promise((resolve) => {
        if (socket.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        socket.once('close', resolve);
        socket.close();
      });
    },
  };
}

describe('WebSocket + Change Stream (интеграционные тесты)', () => {
  let context;
  let server;
  let logger;
  let url;
  let client;

  beforeAll(async () => {
    context = await createTestContext('ws');
    logger = createFakeLogger();
    server = await startNotificationServer({ db: context.db, port: 0, host: '127.0.0.1', logger });
    url = `ws://127.0.0.1:${server.port}`;
  });

  afterAll(async () => {
    if (client) await client.close();
    if (server) await server.close();
    await context.cleanup();
  });

  test('startNotificationServer требует db и возвращает рабочие параметры', async () => {
    await expect(startNotificationServer({})).rejects.toThrow('db is required');
    expect(WS_GROUP).toBe('478');
    expect(server.port).toBeGreaterThan(0);
    expect(server.host).toBe('127.0.0.1');
    expect(server.clients.size).toBe(0);
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('[WS] WebSocket-сервер запущен'));
  });

  test('подключение: приветственное сообщение connected', async () => {
    client = connectWs(url);
    const welcome = await client.next();
    expect(welcome).toMatchObject({
      type: 'connected',
      group: '478',
      message: expect.stringContaining('478'),
    });
    expect(welcome.at).toEqual(expect.any(String));
    await sleep(50);
    expect(server.clients.size).toBe(1);
  });

  test('broadcast доставляет сообщение всем подключённым клиентам', async () => {
    const second = connectWs(url);
    await second.next();
    await sleep(50);
    expect(server.clients.size).toBe(2);
    server.broadcast({ type: 'ping', group: '478' });
    const firstMessage = await client.next();
    const secondMessage = await second.next();
    expect(firstMessage).toEqual({ type: 'ping', group: '478' });
    expect(secondMessage).toEqual({ type: 'ping', group: '478' });
    await second.close();
    await sleep(50);
    expect(server.clients.size).toBe(1);
  });

  test('Change Stream: insert, update, soft delete и фильтрация refreshTokens', async () => {
    const users = context.db.collection('users');
    const userId = new ObjectId();
    await users.insertOne({
      _id: userId,
      name: 'WebSocket Пользователь',
      email: 'ws.user@student.example',
      group_name: '478',
      age: 20,
      course: 2,
      role: 'user',
      passwordHash: 'secret-hash',
      refreshTokens: [],
      created_at: new Date(),
      updated_at: new Date(),
      deleted_at: null,
    });

    const created = await client.next();
    expect(created).toMatchObject({
      type: 'user.created',
      operation: 'insert',
      group: '478',
      data: { _id: String(userId), name: 'WebSocket Пользователь', email: 'ws.user@student.example' },
    });
    expect(created.data.passwordHash).toBeUndefined();
    expect(created.data.refreshTokens).toBeUndefined();
    expect(created.changeId).toEqual(expect.any(String));

    await users.updateOne({ _id: userId }, { $set: { name: 'Обновлённый Пользователь', age: 21 } });
    const updated = await client.next();
    expect(updated).toMatchObject({
      type: 'user.updated',
      operation: 'update',
      data: { _id: String(userId), name: 'Обновлённый Пользователь', age: 21 },
    });

    await users.updateOne(
      { _id: userId },
      { $push: { refreshTokens: { jti: 'token-1', created_at: new Date() } } },
    );
    await sleep(700);
    expect(client.pending()).toBe(0);

    await users.updateOne({ _id: userId }, { $set: { course: 3 } });
    const afterTokens = await client.next();
    expect(afterTokens).toMatchObject({
      type: 'user.updated',
      data: { _id: String(userId), course: 3 },
    });

    await users.updateOne({ _id: userId }, { $set: { deleted_at: new Date() } });
    const softDeleted = await client.next();
    expect(softDeleted).toMatchObject({ type: 'user.deleted', data: { _id: String(userId) } });

    const secondId = new ObjectId();
    await users.insertOne({
      _id: secondId,
      name: 'Удаляемый Жёстко',
      email: 'ws.delete@student.example',
      group_name: '478',
      deleted_at: null,
    });
    const createdSecond = await client.next();
    expect(createdSecond.type).toBe('user.created');
    await users.deleteOne({ _id: secondId });
    const hardDeleted = await client.next();
    expect(hardDeleted).toMatchObject({ type: 'user.deleted', data: { _id: String(secondId) } });
  });

  test('close закрывает соединения и Change Stream', async () => {
    const closingClient = connectWs(url);
    await closingClient.next();
    const closePromise = new Promise((resolve) => {
      closingClient.socket.once('close', () => resolve());
    });
    await server.close();
    await closePromise;
    expect(server.clients.size).toBe(0);
    server = null;
  });
});
