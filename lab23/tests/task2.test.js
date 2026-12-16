'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { connect } = require('../lib/mongo');
const { getAppConfig } = require('../lib/config');
const {
  COLLECTION,
  DEMO_STUDENTS,
  logStudent,
  resetCollection,
  insertDemo,
  selectDemo,
  updateDemo,
  deleteDemo,
  projectionDemo,
  prepareSeed,
  runSection,
} = require('../task2/mongodb-crud');
const { captureLog } = require('./helpers');

const TEST_COLLECTION = 'students_task2_test';
let client;
let db;

before(async () => {
  const { client: connected } = await connect(getAppConfig().mongo);
  client = connected;
  db = client.db(getAppConfig().mongo.database);
});

after(async () => {
  await db.collection(TEST_COLLECTION).drop().catch(() => {});
  await client.close();
});

test('resetCollection создаёт коллекцию и индекс по group_name', async () => {
  await resetCollection(db, TEST_COLLECTION);
  const indexes = await db.collection(TEST_COLLECTION).indexes();
  assert.ok(indexes.some((index) => index.name === 'group_name_1'));
});

test('insertDemo вставляет один и несколько документов', async () => {
  const { log } = captureLog();
  const result = await insertDemo(db, { collectionName: TEST_COLLECTION, log });
  assert.ok(result.first);
  assert.equal(Object.keys(result.many).length, DEMO_STUDENTS.length - 1);
  assert.equal(await db.collection(TEST_COLLECTION).countDocuments(), DEMO_STUDENTS.length);
});

test('selectDemo возвращает все документы, фильтр и пагинацию', async () => {
  const { log } = captureLog();
  await prepareSeed(db, TEST_COLLECTION);
  const result = await selectDemo(db, { collectionName: TEST_COLLECTION, log });
  assert.equal(result.all.length, 5);
  assert.equal(result.byGroup.length, 3);
  assert.equal(result.page.length, 2);
  assert.ok(result.one.name);
});

test('updateDemo применяет $set, $inc, $push и $unset', async () => {
  const { log } = captureLog();
  await prepareSeed(db, TEST_COLLECTION);
  const result = await updateDemo(db, { collectionName: TEST_COLLECTION, log });
  assert.equal(result.setResult.matchedCount, 1);
  assert.equal(result.setResult.modifiedCount, 1);
  assert.equal(result.incResult.matchedCount, 3);
  assert.equal(result.pushResult.modifiedCount, 1);
  assert.equal(result.unsetResult.modifiedCount, 1);
  assert.equal(result.updated.grade, 4.9);
  const withTag = await db.collection(TEST_COLLECTION).findOne({ name: 'Мария Петрова' });
  assert.deepEqual(withTag.tags, ['отличник']);
  const withoutEmail = await db.collection(TEST_COLLECTION).findOne({ name: 'Ольга Кузнецова' });
  assert.equal(withoutEmail.email, undefined);
});

test('deleteDemo удаляет по оценке и по имени', async () => {
  const { log } = captureLog();
  await prepareSeed(db, TEST_COLLECTION);
  const result = await deleteDemo(db, { collectionName: TEST_COLLECTION, log });
  assert.equal(result.lowGrades.deletedCount, 1);
  assert.equal(result.single.deletedCount, 1);
  assert.equal(result.rest.length, 3);
});

test('projectionDemo уменьшает объём выборки', async () => {
  const { log } = captureLog();
  await prepareSeed(db, TEST_COLLECTION);
  const result = await projectionDemo(db, { collectionName: TEST_COLLECTION, log });
  assert.equal(result.full.length, result.projected.length);
  assert.ok(result.projectedBytes < result.fullBytes);
  assert.equal(result.projected[0]._id, undefined);
});

test('prepareSeed создаёт ровно пять документов', async () => {
  await prepareSeed(db, TEST_COLLECTION);
  assert.equal(await db.collection(TEST_COLLECTION).countDocuments(), 5);
});

test('logStudent печатает идентификатор, группу и оценку', () => {
  const { lines, log } = captureLog();
  logStudent({
    _id: 'abc',
    name: 'Иван',
    group_name: '478',
    course: 2,
    grade: 4.5,
    email: 'ivan@example.com',
  }, log);
  assert.match(lines[0], /_id=abc/);
  assert.match(lines[0], /group=478/);
  assert.match(lines[0], /grade=4.5/);
});

test('DEMO_STUDENTS содержит только допустимые группы', () => {
  for (const student of DEMO_STUDENTS) {
    assert.match(student.group_name, /^\d{3}$/);
    assert.ok(student.course >= 1 && student.course <= 4);
    assert.ok(student.grade >= 0 && student.grade <= 5);
  }
  assert.equal(COLLECTION, 'students');
});

test('runSection select наполняет коллекцию и возвращает выборку', async () => {
  const { log } = captureLog();
  const result = await runSection('select', db, {
    collectionName: TEST_COLLECTION,
    log,
  });
  assert.equal(result.all.length, 5);
});
