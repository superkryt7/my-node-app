'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { connect } = require('../lib/mongo');
const { getAppConfig } = require('../lib/config');
const {
  TX_COLLECTION,
  STREAM_COLLECTION,
  replicaSetDemo,
  transactionSuccessDemo,
  transactionRollbackDemo,
  changeStreamDemo,
  readPreferenceDemo,
  summarizeChange,
} = require('../task4/mongodb-transactions');
const { captureLog } = require('./helpers');

let client;
let config;

before(async () => {
  const { client: connected, config: mongoConfig } = await connect(getAppConfig().mongo);
  client = connected;
  config = mongoConfig;
});

after(async () => {
  const db = client.db(config.database);
  await db.collection(TX_COLLECTION).drop().catch(() => {});
  await db.collection(STREAM_COLLECTION).drop().catch(() => {});
  await client.close();
});

test('replicaSetDemo показывает набор rs0 и primary', async () => {
  const { lines, log } = captureLog();
  const status = await replicaSetDemo(client, log);
  assert.equal(status.set, 'rs0');
  assert.ok(status.primary);
  assert.ok(status.members.length >= 1);
  assert.match(lines.join('\n'), /✔ Реплика-сет: rs0/);
});

test('transactionSuccessDemo фиксирует изменения после commit', { timeout: 20000 }, async () => {
  const { log } = captureLog();
  const db = client.db(config.database);
  const result = await transactionSuccessDemo(client, db, log);
  assert.equal(result.total, 2);
  assert.equal(result.grade, 4.8);
});

test('transactionRollbackDemo откатывает вставку при дубликате', { timeout: 20000 }, async () => {
  const { lines, log } = captureLog();
  const db = client.db(config.database);
  const result = await transactionRollbackDemo(client, db, log);
  assert.equal(result.total, 2);
  assert.equal(result.duplicateCode, 11000);
  assert.equal(result.petrDeleted, true);
  const text = lines.join('\n');
  assert.match(text, /\[COMMIT\]|\[ABORT\]/);
  assert.match(text, /\[ABORT\]/);
});

test('summarizeChange описывает insert, update и delete', () => {
  const insert = summarizeChange({
    operationType: 'insert',
    documentKey: { _id: 'abc' },
    fullDocument: { name: 'Иван', _id: 'abc' },
  });
  assert.match(insert, /name: "Иван"/);

  const update = summarizeChange({
    operationType: 'update',
    documentKey: { _id: 'abc' },
    updateDescription: { updatedFields: { grade: 5 } },
  });
  assert.match(update, /grade: 5/);

  const deletion = summarizeChange({
    operationType: 'delete',
    documentKey: { _id: 'abc' },
  });
  assert.match(deletion, /_id: abc/);
});

test('changeStreamDemo получает события insert, update и delete', { timeout: 25000 }, async () => {
  const { lines, log } = captureLog();
  const db = client.db(config.database);
  const result = await changeStreamDemo(client, db, log);
  assert.deepEqual(result.events, ['insert', 'update', 'delete']);
  assert.match(lines.join('\n'), /\[WATCH\] Stream закрыт/);
});

test('readPreferenceDemo замеряет primary, secondaryPreferred и nearest', { timeout: 30000 }, async () => {
  const { lines, log } = captureLog();
  const results = await readPreferenceDemo(config, log);
  assert.deepEqual(results.map((row) => row.mode), ['primary', 'secondaryPreferred', 'nearest']);
  for (const row of results) {
    assert.ok(Number.isFinite(row.avg));
    assert.ok(row.avg >= 0);
  }
  assert.match(lines.join('\n'), /=== Read Preference ===/);
});
