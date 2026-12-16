'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPool } = require('../lib/database');
const { classifyMysqlError } = require('../lib/errors');
const { PoolManager } = require('../lib/pool-manager');
const {
  BIG_DATA_COUNT,
  buildBigDataRow,
  ensureBigData,
  streamBigData,
  compareMemoryDemo,
  runTransactionDemo,
  demoNetworkError,
  demoAuthError,
  demoSyntaxError,
  demoDuplicateError,
  demoNullError,
  demoForeignKeyError,
} = require('../task3/mysql-errors');
const { captureLog } = require('./helpers');

let pool;

test.before(async () => {
  pool = createPool();
});

test.after(async () => {
  await pool.end();
});

test('classifyMysqlError covers network, auth, syntax, conflict and constraints', () => {
  assert.equal(classifyMysqlError({ code: 'ECONNREFUSED' }), 'network');
  assert.equal(classifyMysqlError({ code: 'ETIMEDOUT' }), 'network');
  assert.equal(classifyMysqlError({ code: 'PROTOCOL_CONNECTION_LOST' }), 'network');
  assert.equal(classifyMysqlError({ code: 'ER_ACCESS_DENIED_ERROR' }), 'auth');
  assert.equal(classifyMysqlError({ code: 'ER_PARSE_ERROR' }), 'syntax');
  assert.equal(classifyMysqlError({ code: 'ER_DUP_ENTRY' }), 'conflict');
  assert.equal(classifyMysqlError({ code: 'ER_NO_REFERENCED_ROW' }), 'constraint');
  assert.equal(classifyMysqlError({ code: 'ER_NO_REFERENCED_ROW_2' }), 'constraint');
  assert.equal(classifyMysqlError({ code: 'ER_BAD_NULL_ERROR' }), 'constraint');
  assert.equal(classifyMysqlError({ code: 'UNKNOWN' }), 'other');
});

test('demoNetworkError reports ECONNREFUSED and network category', async () => {
  const { lines, log } = captureLog();
  const result = await demoNetworkError(log);
  assert.equal(result.actualCode, 'ECONNREFUSED');
  assert.equal(result.category, 'network');
  const text = lines.join('\n');
  assert.match(text, /\[ECONNREFUSED\] Сервер недоступен: localhost:9999/);
  assert.match(text, /ETIMEDOUT/);
  assert.match(text, /PROTOCOL_CONNECTION_LOST/);
});

test('demoAuthError reports ER_ACCESS_DENIED_ERROR', async () => {
  const { lines, log } = captureLog();
  const result = await demoAuthError(log);
  assert.equal(result.code, 'ER_ACCESS_DENIED_ERROR');
  assert.equal(result.category, 'auth');
  assert.match(lines.join('\n'), /Неверный пароль для пользователя student/);
});

test('demoSyntaxError reports ER_PARSE_ERROR', async () => {
  const { lines, log } = captureLog();
  const result = await demoSyntaxError(pool, log);
  assert.equal(result.code, 'ER_PARSE_ERROR');
  assert.equal(result.category, 'syntax');
  assert.match(lines.join('\n'), /SELECT \* FRM students/);
});

test('demoDuplicateError reports ER_DUP_ENTRY', async () => {
  const { lines, log } = captureLog();
  const result = await demoDuplicateError(pool, log);
  assert.equal(result.code, 'ER_DUP_ENTRY');
  assert.equal(result.category, 'conflict');
  assert.match(lines.join('\n'), /Дублирование ключа: id=1/);
});

test('demoNullError reports ER_BAD_NULL_ERROR', async () => {
  const { lines, log } = captureLog();
  const result = await demoNullError(pool, log);
  assert.equal(result.code, 'ER_BAD_NULL_ERROR');
  assert.equal(result.category, 'constraint');
  assert.match(lines.join('\n'), /NULL в NOT NULL столбце: name/);
});

test('demoForeignKeyError reports ER_NO_REFERENCED_ROW_2', async () => {
  const { lines, log } = captureLog();
  const result = await demoForeignKeyError(pool, log);
  assert.ok(['ER_NO_REFERENCED_ROW', 'ER_NO_REFERENCED_ROW_2'].includes(result.code));
  assert.equal(result.category, 'constraint');
  assert.match(lines.join('\n'), /Нарушение внешнего ключа/);
});

test('PoolManager listens to pool error and recreates pool on critical error', async () => {
  const { lines, log } = captureLog();
  const manager = new PoolManager({}, { log });
  try {
    assert.equal(manager.generation, 1);
    manager.rawPool.emit(
      'error',
      Object.assign(new Error('connection lost'), { code: 'PROTOCOL_CONNECTION_LOST' })
    );
    await manager.waitForIdle();
    assert.equal(manager.generation, 2);
    const [rows] = await manager.query('SELECT 1 AS ok');
    assert.equal(Number(rows[0].ok), 1);
    const text = lines.join('\n');
    assert.match(text, /\[POOL ERROR\] PROTOCOL_CONNECTION_LOST/);
    assert.match(text, /Пересоздание пула/);
  } finally {
    await manager.end();
  }
});

test('buildBigDataRow is deterministic and covers groups/courses', () => {
  const first = buildBigDataRow(1);
  assert.deepEqual(first, {
    id: 1,
    name: 'Студент 000001',
    group_name: '478',
    course: 1,
    grade: first.grade,
  });
  assert.equal(buildBigDataRow(2).group_name, '479');
  assert.equal(buildBigDataRow(3).group_name, '480');
  assert.equal(buildBigDataRow(5).course, 1);
  assert.equal(buildBigDataRow(1).grade, buildBigDataRow(1).grade);
});

test('ensureBigData generates 100000 rows and is idempotent', async () => {
  const first = await ensureBigData(pool, BIG_DATA_COUNT, () => {});
  assert.equal(first.total, BIG_DATA_COUNT);
  const second = await ensureBigData(pool, BIG_DATA_COUNT, () => {});
  assert.equal(second.generated, 0);
  assert.equal(second.total, BIG_DATA_COUNT);
});

test('streamBigData reads 100000 rows with data/end progress', async () => {
  const { lines, log } = captureLog();
  const result = await streamBigData(pool, { log });
  assert.equal(result.count, BIG_DATA_COUNT);
  assert.equal(result.byGroup['478'] + result.byGroup['479'] + result.byGroup['480'], BIG_DATA_COUNT);
  assert.ok(result.elapsedMs > 0);
  assert.ok(result.peakRssMb > 0);
  const text = lines.join('\n');
  assert.match(text, /\[STREAM\] Получено: 10000 \(10%\)/);
  assert.match(text, /\[STREAM\] Получено: 50000 \(50%\)/);
  assert.match(text, /\[STREAM\] Получено: 100000 \(100%\)/);
});

test('compareMemoryDemo measures buffered SELECT and stream independently', async () => {
  const { lines, log } = captureLog();
  const result = await compareMemoryDemo(pool, log);
  assert.equal(result.buffered.count, BIG_DATA_COUNT);
  assert.equal(result.streamed.count, BIG_DATA_COUNT);
  assert.ok(result.buffered.peakRssMb > 0);
  assert.ok(result.streamed.peakRssMb > 0);
  assert.ok(result.buffered.deltaRssMb >= 0);
  assert.ok(result.streamed.deltaRssMb >= 0);
  assert.ok(result.savedPercent >= 0 && result.savedPercent <= 100);
  assert.match(lines.join('\n'), /Сравнение памяти/);
});

test('runTransactionDemo commits two inserts', async () => {
  const { lines, log } = captureLog();
  const result = await runTransactionDemo(pool, { fail: false }, log);
  assert.equal(result.committed, true);
  assert.equal(result.rolledBack, false);
  assert.equal(result.total, 2);
  assert.match(lines.join('\n'), /Commit выполнен/);
  assert.match(lines.join('\n'), /Соединение возвращено в пул/);
});

test('runTransactionDemo rolls back all inserts on duplicate', async () => {
  const { lines, log } = captureLog();
  const result = await runTransactionDemo(pool, { fail: true }, log);
  assert.equal(result.committed, false);
  assert.equal(result.rolledBack, true);
  assert.equal(result.errorCode, 'ER_DUP_ENTRY');
  assert.equal(result.total, 0);
  const text = lines.join('\n');
  assert.match(text, /INSERT 3 не выполнен \(дубликат\)/);
  assert.match(text, /Rollback выполнен/);
});
