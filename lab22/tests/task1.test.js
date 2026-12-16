'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getDbConfig } = require('../lib/config');
const { describeConnectionError } = require('../lib/errors');
const {
  runSingleConnection,
  runPoolConnection,
  printSingleSummary,
  printPoolSummary,
} = require('../task1/mysql-connect');
const { captureLog } = require('./helpers');

test('config reads connection parameters from .env and uses student user', () => {
  const config = getDbConfig();
  assert.equal(config.host, 'localhost');
  assert.equal(config.port, 3306);
  assert.equal(config.user, 'student');
  assert.equal(config.database, 'lab22_478');
  assert.equal(config.connectionLimit, 10);
  assert.notEqual(config.user, 'root');
  assert.equal(typeof config.password, 'string');
});

test('config overrides do not mutate base parameters', () => {
  const base = getDbConfig();
  const override = getDbConfig({ port: 9999, password: 'wrong-password' });
  assert.equal(override.port, 9999);
  assert.equal(override.password, 'wrong-password');
  assert.equal(base.port, 3306);
  assert.notEqual(base.password, 'wrong-password');
});

test('single connection returns server version, database and user', async () => {
  const info = await runSingleConnection();
  assert.match(info.version, /MariaDB|MySQL/i);
  assert.equal(info.databaseName, 'lab22_478');
  assert.match(info.user, /^student@/);
  assert.equal(info.closed, true);
});

test('pool connection returns limit 10 and executes a second query', async () => {
  const info = await runPoolConnection();
  assert.match(info.version, /MariaDB|MySQL/i);
  assert.equal(info.databaseName, 'lab22_478');
  assert.equal(info.limit, 10);
  assert.equal(info.reused, true);
  assert.equal(info.reusedValue, 1);
});

test('printSingleSummary outputs required lines', () => {
  const { lines, log } = captureLog();
  printSingleSummary(
    { version: '8.0.35', databaseName: 'lab22_478', user: 'student@localhost' },
    log
  );
  const text = lines.join('\n');
  assert.match(text, /Одиночное соединение/);
  assert.match(text, /Подключение установлено/);
  assert.match(text, /Версия MySQL: 8\.0\.35/);
  assert.match(text, /Текущая БД: lab22_478/);
  assert.match(text, /Пользователь: student@localhost/);
  assert.match(text, /Соединение закрыто/);
});

test('printPoolSummary outputs pool limit and readiness', () => {
  const { lines, log } = captureLog();
  printPoolSummary(
    {
      version: '8.0.35',
      databaseName: 'lab22_478',
      user: 'student@localhost',
      limit: 10,
      reusedValue: 1,
    },
    log
  );
  const text = lines.join('\n');
  assert.match(text, /Пул создан \(лимит: 10\)/);
  assert.match(text, /Соединений в пуле: 10/);
  assert.match(text, /Пул готов к работе/);
});

test('wrong password produces ER_ACCESS_DENIED_ERROR', async () => {
  await assert.rejects(
    runSingleConnection({ password: 'wrong-password' }),
    (error) => error.code === 'ER_ACCESS_DENIED_ERROR'
  );
  const message = describeConnectionError(
    { code: 'ER_ACCESS_DENIED_ERROR' },
    { user: 'student' }
  );
  assert.match(message, /ER_ACCESS_DENIED_ERROR/);
  assert.match(message, /student/);
});

test('closed port produces ECONNREFUSED and friendly description', async () => {
  await assert.rejects(
    runSingleConnection({ port: 9999, connectTimeout: 2000 }),
    (error) => error.code === 'ECONNREFUSED'
  );
  const message = describeConnectionError(
    { code: 'ECONNREFUSED' },
    { host: 'localhost', port: 9999 }
  );
  assert.equal(message, '[ECONNREFUSED] Сервер недоступен: localhost:9999');
});
