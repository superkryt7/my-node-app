'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { buildMongoUri, getMongoConfig } = require('../lib/config');
const { connect, getServerInfo, getReplicaSetStatus, isValidObjectId } = require('../lib/mongo');
const { describeMongoError, mapMongoErrorToHttp, isDuplicateKey } = require('../lib/errors');
const { runConnectionDemo, runHeartbeatDemo } = require('../task1/mongodb-connect');
const { captureLog } = require('./helpers');

test('buildMongoUri собирает URI с authSource и replicaSet', () => {
  const uri = buildMongoUri({
    host: 'localhost',
    port: 27017,
    user: 'student',
    password: 'p@ss word',
    database: 'lab23_478',
    authSource: 'lab23_478',
    replicaSet: 'rs0',
  });
  assert.match(uri, /^mongodb:\/\/student:p%40ss%20word@localhost:27017\/lab23_478\?/);
  assert.match(uri, /authSource=lab23_478/);
  assert.match(uri, /replicaSet=rs0/);
});

test('getMongoConfig по умолчанию использует lab23_478 и rs0', () => {
  const config = getMongoConfig();
  assert.equal(config.database, 'lab23_478');
  assert.equal(config.replicaSet, 'rs0');
  assert.equal(config.authSource, 'lab23_478');
  assert.equal(config.maxPoolSize, 10);
  assert.match(config.uri, /lab23_478/);
});

test('isValidObjectId принимает 24 hex-символа и отвергает мусор', () => {
  assert.equal(isValidObjectId('6b2213e17e83d98f97b29abc'), true);
  assert.equal(isValidObjectId('not-an-id'), false);
  assert.equal(isValidObjectId('123'), false);
});

test('connect и ping устанавливают соединение', async () => {
  const { client, config } = await connect();
  try {
    const result = await client.db().admin().command({ ping: 1 });
    assert.equal(result.ok, 1);
    assert.equal(config.database, 'lab23_478');
  } finally {
    await client.close();
  }
});

test('getServerInfo возвращает версию и список БД', async () => {
  const { client, config } = await connect();
  try {
    const info = await getServerInfo(client, config.database);
    assert.match(info.version, /^\d+\.\d+\.\d+$/);
    assert.ok(info.databases.includes('admin'));
    assert.ok(Array.isArray(info.collections));
    assert.equal(info.maxPoolSize, 10);
    assert.equal(info.setName, 'rs0');
  } finally {
    await client.close();
  }
});

test('getReplicaSetStatus показывает primary и набор rs0', async () => {
  const { client } = await connect();
  try {
    const status = await getReplicaSetStatus(client);
    assert.equal(status.set, 'rs0');
    assert.ok(status.primary);
    assert.ok(status.members.length >= 1);
    assert.equal(status.members[0].stateStr, 'PRIMARY');
  } finally {
    await client.close();
  }
});

test('describeMongoError объясняет ошибку аутентификации', () => {
  const error = new Error('Authentication failed.');
  error.name = 'MongoServerError';
  error.code = 18;
  const text = describeMongoError(error, { user: 'student' });
  assert.match(text, /AuthenticationFailed/);
  assert.match(text, /student/);
});

test('describeMongoError объясняет ECONNREFUSED', () => {
  const error = new Error('connect ECONNREFUSED 127.0.0.1:27017');
  error.name = 'MongoServerSelectionError';
  const text = describeMongoError(error, { host: 'localhost', port: 27017 });
  assert.match(text, /ECONNREFUSED|MongoServerSelectionError/);
});

test('mapMongoErrorToHttp переводит дубликат в 409', () => {
  const error = new Error('E11000 duplicate key');
  error.code = 11000;
  error.keyPattern = { email: 1 };
  assert.equal(isDuplicateKey(error), true);
  const mapping = mapMongoErrorToHttp(error);
  assert.equal(mapping.status, 409);
  assert.equal(mapping.code, 'CONFLICT');
  assert.match(mapping.message, /email/);
});

test('runConnectionDemo печатает подключение и информацию о сервере', async () => {
  const { lines, log } = captureLog();
  const info = await runConnectionDemo({ log });
  const text = lines.join('\n');
  assert.match(text, /=== Подключение к MongoDB ===/);
  assert.match(text, /✔ Подключение установлено/);
  assert.match(text, /=== Информация о сервере ===/);
  assert.match(text, /✖ Соединение закрыто/);
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
});

test('runHeartbeatDemo получает heartbeat и закрывает соединение', { timeout: 20000 }, async () => {
  const { lines, log } = captureLog();
  const result = await runHeartbeatDemo({ log, durationMs: 3000 });
  const text = lines.join('\n');
  assert.ok(result.succeeded >= 1);
  assert.match(text, /\[HEARTBEAT\] Успешно/);
  assert.match(text, /✔ Соединение стабильно/);
  assert.match(text, /✖ Соединение закрыто/);
});
