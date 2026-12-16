'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { connect } = require('../lib/mongo');
const { getAppConfig } = require('../lib/config');
const {
  BIG_COLLECTION,
  GROUPS_COLLECTION,
  ensureGroups,
  ensureBigCollection,
  iterateCursorDemo,
  memoryDemo,
  aggregationDemo,
  indexesDemo,
  textSearchDemo,
  prepareDemo,
} = require('../task3/mongodb-advanced');
const { GROUPS } = require('../lib/common');
const { captureLog } = require('./helpers');

const COUNT = 500;
let client;
let db;

before(async () => {
  const { client: connected } = await connect(getAppConfig().mongo);
  client = connected;
  db = client.db(getAppConfig().mongo.database);
});

after(async () => {
  await db.collection(BIG_COLLECTION).drop().catch(() => {});
  await db.collection(GROUPS_COLLECTION).drop().catch(() => {});
  await client.close();
});

test('ensureGroups создаёт справочник 478–482', async () => {
  const { log } = captureLog();
  const created = await ensureGroups(db, log);
  assert.equal(created, GROUPS.length);
  const rows = await db.collection(GROUPS_COLLECTION).find({}).sort({ name: 1 }).toArray();
  assert.deepEqual(rows.map((row) => row.name), GROUPS);
  assert.ok(rows.every((row) => row.curator));
});

test('ensureBigCollection генерирует заданное количество документов', async () => {
  const { log } = captureLog();
  const result = await ensureBigCollection(db, { count: COUNT, log });
  assert.equal(result.generated, COUNT);
  assert.equal(await db.collection(BIG_COLLECTION).countDocuments(), COUNT);
  const groups = await db.collection(BIG_COLLECTION).distinct('group_name');
  assert.deepEqual(groups.sort(), ['478', '479', '480']);
});

test('ensureBigCollection не пересоздаёт коллекцию с тем же количеством', async () => {
  const { log } = captureLog();
  const result = await ensureBigCollection(db, { count: COUNT, log });
  assert.equal(result.generated, 0);
  assert.equal(result.total, COUNT);
});

test('iterateCursorDemo читает документы через for await', { timeout: 20000 }, async () => {
  const { log } = captureLog();
  const result = await iterateCursorDemo(db, { log, limit: COUNT, batchSize: 100 });
  assert.equal(result.count, COUNT);
  const total = Object.values(result.byGroup).reduce((sum, value) => sum + value, 0);
  assert.equal(total, COUNT);
  assert.ok(result.peakRssMb > 0);
});

test('memoryDemo загружает небольшой набор через toArray без ошибки', { timeout: 30000 }, async () => {
  const { log } = captureLog();
  const result = await memoryDemo(db, { log });
  assert.equal(result.oom, false);
  assert.equal(result.exitCode, 0);
});

test('aggregationDemo считает средний балл, курсы и $lookup', async () => {
  const { log } = captureLog();
  const result = await aggregationDemo(db, { log });
  assert.equal(result.byGroup.length, 3);
  assert.equal(result.byCourse.length, 4);
  assert.equal(result.top.length, 10);
  assert.equal(result.lookup.length, 3);
  const group478 = result.lookup.find((row) => row.group_name === '478');
  assert.equal(group478.curator, 'Иванов И.И.');
  assert.ok(group478.avgGrade > 0);
});

test('indexesDemo сравнивает explain без индекса и с индексом', async () => {
  const { log } = captureLog();
  const result = await indexesDemo(db, { log, count: COUNT });
  assert.equal(result.without.totalDocsExamined, COUNT);
  assert.equal(result.with.totalDocsExamined, 1);
  const indexes = await db.collection(BIG_COLLECTION).indexes();
  const names = indexes.map((index) => index.name);
  assert.ok(names.includes('group_name_1'));
  assert.ok(names.includes('group_name_1_grade_-1'));
  assert.ok(names.includes('email_1'));
});

test('textSearchDemo находит документы по текстовому индексу', async () => {
  const { log } = captureLog();
  const result = await textSearchDemo(db, { log });
  assert.ok(result.found > 0);
  assert.ok(result.top.length > 0);
  assert.ok(result.top[0].score > 0);
});

test('prepareDemo готовит группы и большую коллекцию', async () => {
  const { log } = captureLog();
  const result = await prepareDemo(db, { count: COUNT, log });
  assert.equal(result.total, COUNT);
  assert.equal(await db.collection(GROUPS_COLLECTION).countDocuments(), GROUPS.length);
});
