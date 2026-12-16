'use strict';

const { GROUP } = require('../lib/common');
const { round } = require('../lib/common');

const COLLECTION = 'students';

const DEMO_STUDENTS = [
  {
    name: 'Иван Иванов',
    group_name: GROUP,
    course: 2,
    grade: 4.5,
    email: 'ivan.ivanov@student.example',
  },
  {
    name: 'Мария Петрова',
    group_name: GROUP,
    course: 2,
    grade: 3.8,
    email: 'maria.petrova@student.example',
  },
  {
    name: 'Пётр Смирнов',
    group_name: '479',
    course: 1,
    grade: 4.2,
    email: 'petr.smirnov@student.example',
  },
  {
    name: 'Ольга Кузнецова',
    group_name: GROUP,
    course: 3,
    grade: 4.8,
    email: 'olga.kuznetsova@student.example',
  },
  {
    name: 'Анна Соколова',
    group_name: '480',
    course: 2,
    grade: 3.1,
    email: 'anna.sokolova@student.example',
  },
];

function logStudent(row, log = console.log) {
  log(
    `_id=${row._id}, name=${row.name}, group=${row.group_name}, ` +
    `course=${row.course}, grade=${row.grade}, email=${row.email || '—'}`
  );
}

async function resetCollection(db, name = COLLECTION) {
  const collection = db.collection(name);
  await collection.drop().catch((error) => {
    if (error.codeName !== 'NamespaceNotFound') throw error;
  });
  await db.createCollection(name);
  await collection.createIndex({ group_name: 1 }, { name: 'group_name_1' });
}

async function insertDemo(db, { collectionName = COLLECTION, reset = true, log = console.log } = {}) {
  if (reset) {
    await resetCollection(db, collectionName);
    log('=== Коллекция students (группа 478) ===');
  }
  const collection = db.collection(collectionName);
  const [first, ...rest] = DEMO_STUDENTS;
  const single = await collection.insertOne({ ...first, created_at: new Date() });
  log('--- INSERT ---');
  log(`✔ Вставлен: insertedId=${single.insertedId}`);
  const many = await collection.insertMany(
    rest.map((student) => ({ ...student, created_at: new Date() })),
  );
  const ids = Object.values(many.insertedIds).map(String).join(', ');
  log(`✔ Вставлено ${many.insertedCount} документа: insertedIds={${ids}}`);
  return { first: single.insertedId, many: many.insertedIds };
}

async function selectDemo(db, { collectionName = COLLECTION, log = console.log } = {}) {
  const collection = db.collection(collectionName);
  log('--- SELECT ---');
  const all = await collection.find({}).sort({ name: 1 }).toArray();
  log(`Все документы (${all.length}):`);
  for (const row of all) logStudent(row, log);

  const byGroup = await collection
    .find({ group_name: GROUP })
    .sort({ grade: -1 })
    .toArray();
  log(`С фильтром по группе ${GROUP} (${byGroup.length}):`);
  for (const row of byGroup) logStudent(row, log);

  const page = await collection
    .find({})
    .sort({ name: 1 })
    .skip(1)
    .limit(2)
    .toArray();
  log('Пагинация (skip=1, limit=2):');
  for (const row of page) logStudent(row, log);

  const one = await collection.findOne({ _id: all[0]._id });
  log(`findOne({ _id: '${one._id}' }):`);
  logStudent(one, log);
  return { all, byGroup, page, one };
}

async function updateDemo(db, { collectionName = COLLECTION, log = console.log } = {}) {
  const collection = db.collection(collectionName);
  log('--- UPDATE ---');
  const setResult = await collection.updateOne(
    { name: 'Иван Иванов' },
    { $set: { grade: 4.9 } },
  );
  log(`✔ updateOne ($set grade=4.9): matchedCount=${setResult.matchedCount}, modifiedCount=${setResult.modifiedCount}`);

  const incResult = await collection.updateMany(
    { group_name: GROUP },
    { $inc: { course: 1 } },
  );
  log(`✔ updateMany (group=${GROUP}, $inc course+1): matchedCount=${incResult.matchedCount}, modifiedCount=${incResult.modifiedCount}`);

  const pushResult = await collection.updateOne(
    { name: 'Мария Петрова' },
    { $push: { tags: 'отличник' } },
  );
  log(`✔ updateOne ($push tags): matchedCount=${pushResult.matchedCount}, modifiedCount=${pushResult.modifiedCount}`);

  const unsetResult = await collection.updateOne(
    { name: 'Ольга Кузнецова' },
    { $unset: { email: '' } },
  );
  log(`✔ updateOne ($unset email): matchedCount=${unsetResult.matchedCount}, modifiedCount=${unsetResult.modifiedCount}`);

  const updated = await collection.findOne({ name: 'Иван Иванов' });
  log('Документ после обновления:');
  logStudent(updated, log);
  const withTag = await collection.findOne({ name: 'Мария Петрова' });
  log(`Мария после $push: tags=${JSON.stringify(withTag.tags)}`);
  return { setResult, incResult, pushResult, unsetResult, updated };
}

async function deleteDemo(db, { collectionName = COLLECTION, log = console.log } = {}) {
  const collection = db.collection(collectionName);
  log('--- DELETE ---');
  const lowGrades = await collection.deleteMany({ grade: { $lt: 3.2 } });
  log(`✔ deleteMany (grade < 3.2): deletedCount=${lowGrades.deletedCount}`);
  const single = await collection.deleteOne({ name: 'Пётр Смирнов' });
  log(`✔ deleteOne (Пётр Смирнов): deletedCount=${single.deletedCount}`);
  const rest = await collection.find({}).sort({ name: 1 }).toArray();
  log(`Осталось документов: ${rest.length}`);
  return { lowGrades, single, rest };
}

async function projectionDemo(db, { collectionName = COLLECTION, log = console.log } = {}) {
  const collection = db.collection(collectionName);
  log('--- ПРОЕКЦИИ ---');
  const full = await collection.find({}).toArray();
  const projected = await collection
    .find({}, { projection: { name: 1, grade: 1, _id: 0 } })
    .toArray();
  const fullBytes = Buffer.byteLength(JSON.stringify(full), 'utf8');
  const projectedBytes = Buffer.byteLength(JSON.stringify(projected), 'utf8');
  log(`Полная выборка: ${full.length} документов, ${fullBytes} байт`);
  log(`Проекция { name, grade, _id: 0 }: ${projected.length} документов, ${projectedBytes} байт`);
  log(`✔ Экономия трафика: ${round((1 - projectedBytes / fullBytes) * 100, 1)}%`);
  log('Пример проекции:');
  for (const row of projected.slice(0, 3)) {
    log(`{ name: "${row.name}", grade: ${row.grade} }`);
  }
  return { full, projected, fullBytes, projectedBytes };
}

async function filterDemo(db, { collectionName = COLLECTION, log = console.log } = {}) {
  const collection = db.collection(collectionName);
  log(`--- FIND с фильтром: группа ${GROUP} ---`);
  const rows = await collection
    .find({ group_name: GROUP })
    .sort({ grade: -1 })
    .toArray();
  log(`Найдено документов: ${rows.length}`);
  for (const row of rows) logStudent(row, log);
  return { rows };
}

async function sortDemo(db, { collectionName = COLLECTION, log = console.log } = {}) {
  const collection = db.collection(collectionName);
  log('--- FIND с сортировкой: grade по убыванию ---');
  const rows = await collection.find({}).sort({ grade: -1 }).toArray();
  log(`Отсортировано документов: ${rows.length}`);
  for (const row of rows) logStudent(row, log);
  return { rows };
}

async function pageDemo(db, { collectionName = COLLECTION, log = console.log } = {}) {
  const collection = db.collection(collectionName);
  log('--- FIND с пагинацией: skip=1, limit=2 ---');
  const rows = await collection
    .find({})
    .sort({ name: 1 })
    .skip(1)
    .limit(2)
    .toArray();
  const total = await collection.countDocuments();
  log(`Всего документов: ${total}, на странице: ${rows.length}`);
  for (const row of rows) logStudent(row, log);
  return { rows, total };
}

async function prepareSeed(db, collectionName = COLLECTION) {
  await resetCollection(db, collectionName);
  await insertDemo(db, { collectionName, reset: false, log: () => {} });
}

function parseSection(argv) {
  const raw = argv.find((arg) => arg.startsWith('--section='));
  if (raw) return raw.split('=')[1];
  const index = argv.indexOf('--section');
  if (index >= 0 && argv[index + 1]) return argv[index + 1];
  return 'all';
}

async function runSection(section, db, { collectionName = COLLECTION, log = console.log } = {}) {
  switch (section) {
    case 'create':
    case 'insert':
      return insertDemo(db, { collectionName, reset: true, log });
    case 'select':
      await prepareSeed(db, collectionName);
      return selectDemo(db, { collectionName, log });
    case 'filter':
      await prepareSeed(db, collectionName);
      return filterDemo(db, { collectionName, log });
    case 'sort':
      await prepareSeed(db, collectionName);
      return sortDemo(db, { collectionName, log });
    case 'page':
      await prepareSeed(db, collectionName);
      return pageDemo(db, { collectionName, log });
    case 'update':
      await prepareSeed(db, collectionName);
      return updateDemo(db, { collectionName, log });
    case 'delete':
      await prepareSeed(db, collectionName);
      return deleteDemo(db, { collectionName, log });
    case 'projection':
      await prepareSeed(db, collectionName);
      return projectionDemo(db, { collectionName, log });
    case 'all': {
      const results = {};
      results.insert = await insertDemo(db, { collectionName, reset: true, log });
      results.select = await selectDemo(db, { collectionName, log });
      results.update = await updateDemo(db, { collectionName, log });
      results.delete = await deleteDemo(db, { collectionName, log });
      results.projection = await projectionDemo(db, { collectionName, log });
      return results;
    }
    default:
      throw new Error(`Неизвестная секция: ${section}`);
  }
}

async function main() {
  const section = parseSection(process.argv.slice(2));
  const { MongoClient } = require('mongodb');
  const { getMongoConfig, getClientOptions } = require('../lib/config');
  const config = getMongoConfig();
  const client = new MongoClient(config.uri, getClientOptions(config));
  await client.connect();
  try {
    await runSection(section, client.db(config.database));
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  COLLECTION,
  DEMO_STUDENTS,
  logStudent,
  resetCollection,
  insertDemo,
  selectDemo,
  updateDemo,
  deleteDemo,
  projectionDemo,
  filterDemo,
  sortDemo,
  pageDemo,
  prepareSeed,
  parseSection,
  runSection,
  main,
};
