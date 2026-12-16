'use strict';

const { spawn } = require('child_process');
const { MongoClient } = require('mongodb');
const { getMongoConfig, getClientOptions } = require('../lib/config');
const { buildBigStudent } = require('../lib/seed-students');
const { GROUPS, round } = require('../lib/common');

const BIG_COLLECTION = 'students_big';
const GROUPS_COLLECTION = 'groups';
const BIG_COUNT = Number(process.env.LAB23_BIG_COUNT || 1_000_000);
const BIG_BATCH = 5000;
const CURSOR_LIMIT = 10000;
const CURSOR_BATCH = 1000;

const CURATORS = {
  478: 'Иванов И.И.',
  479: 'Петрова А.С.',
  480: 'Смирнов В.П.',
  481: 'Кузнецова Е.А.',
  482: 'Соколов Д.Н.',
};

async function ensureGroups(db, log = () => {}) {
  const collection = db.collection(GROUPS_COLLECTION);
  for (const name of GROUPS) {
    await collection.updateOne(
      { name },
      { $set: { name, curator: CURATORS[name] || 'Куратор' } },
      { upsert: true },
    );
  }
  log(`Справочник групп: ${GROUPS.join(', ')}`);
  return GROUPS.length;
}

async function ensureBigCollection(db, options = {}) {
  const {
    count = BIG_COUNT,
    log = console.log,
    force = false,
  } = options;
  const collection = db.collection(BIG_COLLECTION);
  const existing = await collection.countDocuments();
  if (!force && existing === count) {
    log(`Коллекция ${BIG_COLLECTION} уже содержит ${count} документов`);
    return { generated: 0, total: existing };
  }
  await collection.drop().catch((error) => {
    if (error.codeName !== 'NamespaceNotFound') throw error;
  });
  await db.createCollection(BIG_COLLECTION);
  log(`Генерация ${count} документов в ${BIG_COLLECTION}...`);
  const started = Date.now();
  for (let start = 0; start < count; start += BIG_BATCH) {
    const end = Math.min(start + BIG_BATCH, count);
    const docs = [];
    for (let index = start; index < end; index += 1) {
      docs.push(buildBigStudent(index, count));
    }
    await collection.insertMany(docs, { ordered: false });
    if (end % 100000 === 0 || end === count) {
      log(`[BIG] ${end} / ${count} (${((end / count) * 100).toFixed(0)}%)`);
    }
  }
  const elapsed = Date.now() - started;
  log(`✔ Коллекция ${BIG_COLLECTION} готова: ${count} документов за ${(elapsed / 1000).toFixed(1)} с`);
  return { generated: count, total: count, elapsedMs: elapsed };
}

async function iterateCursorDemo(db, options = {}) {
  const {
    log = console.log,
    limit = CURSOR_LIMIT,
    batchSize = CURSOR_BATCH,
  } = options;
  const collection = db.collection(BIG_COLLECTION);
  log('=== Курсоры ===');
  log(`Итерация через for await (batchSize=${batchSize}, limit=${limit}):`);
  const memoryStart = process.memoryUsage();
  let peakRss = memoryStart.rss;
  let peakHeap = memoryStart.heapUsed;
  let count = 0;
  const byGroup = {};
  const started = process.hrtime.bigint();
  const cursor = collection.find({}, { batchSize }).sort({ _id: 1 }).limit(limit);
  for await (const doc of cursor) {
    count += 1;
    byGroup[doc.group_name] = (byGroup[doc.group_name] || 0) + 1;
    if (count % 1000 === 0) {
      const memory = process.memoryUsage();
      if (memory.rss > peakRss) peakRss = memory.rss;
      if (memory.heapUsed > peakHeap) peakHeap = memory.heapUsed;
    }
  }
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  log(`✔ Получено ${count} документов за ${(elapsedMs / 1000).toFixed(2)} сек`);
  log(`Пик памяти: ${round(peakRss / 1048576, 1)} МБ (heap ${round(peakHeap / 1048576, 1)} МБ)`);
  log(`Распределение по группам: ${Object.entries(byGroup).map(([name, value]) => `${name}=${value}`).join(', ')}`);

  const nextCursor = collection.find({}).sort({ _id: 1 }).limit(3);
  const first = [];
  for (let index = 0; index < 3; index += 1) {
    const doc = await nextCursor.next();
    if (doc) first.push(doc);
  }
  await nextCursor.close();
  log(`cursor.next() по одному: ${first.map((doc) => doc.name).join(', ')}`);
  log('cursor.close(): курсор закрыт');
  return { count, elapsedMs, peakRssMb: round(peakRss / 1048576, 1), byGroup };
}

async function estimateDocumentSize(collection, sampleSize = 200) {
  const sample = await collection.find({}).limit(sampleSize).toArray();
  if (sample.length === 0) return 0;
  const total = sample.reduce((sum, doc) => sum + Buffer.byteLength(JSON.stringify(doc), 'utf8'), 0);
  return total / sample.length;
}

function findWinningStage(plan) {
  if (!plan) return 'UNKNOWN';
  if (plan.inputStage) return findWinningStage(plan.inputStage);
  if (plan.queryPlan) return findWinningStage(plan.queryPlan);
  if (plan.stage) return plan.stage;
  return 'UNKNOWN';
}

async function runToArrayChild() {
  const config = getMongoConfig();
  const client = new MongoClient(config.uri, getClientOptions(config));
  await client.connect();
  try {
    const collection = client.db(config.database).collection(BIG_COLLECTION);
    const docs = await collection.find({}, { batchSize: 10000 }).toArray();
    process.stdout.write(`TOARRAY_OK:${docs.length}\n`);
  } finally {
    await client.close();
  }
}

function runToArrayOom(collection, log = console.log) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--max-old-space-size=64', __filename, '--toarray-child'], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', reject);
    child.on('close', async (code) => {
      const oom = /heap out of memory|Allocation failed|Reached heap limit/i.test(stderr);
      const okLine = stdout.split(/\r?\n/).find((line) => line.startsWith('TOARRAY_OK:'));
      let estimateMb = null;
      try {
        const avgBytes = await estimateDocumentSize(collection);
        const total = await collection.countDocuments();
        estimateMb = round((avgBytes * total) / 1048576, 0);
      } catch (error) {
        estimateMb = null;
      }
      if (oom) {
        log('через toArray():');
        log('✖ Ошибка: JavaScript heap out of memory');
        if (estimateMb) log(`Требуется ~${estimateMb} МБ памяти (heap limit 64 МБ)`);
        const detail = (stderr.match(/(?:FATAL ERROR|RangeError)[^\n]*/i) || [])[0];
        if (detail) log(`Детали: ${detail.trim()}`);
        resolve({ oom: true, exitCode: code, estimateMb });
        return;
      }
      if (code === 0 && okLine) {
        log(`через toArray(): загружено ${okLine.slice('TOARRAY_OK:'.length)} документов в память`);
        resolve({ oom: false, exitCode: code, estimateMb });
        return;
      }
      reject(new Error(`toArray child failed (${code}): ${stderr || stdout}`));
    });
  });
}

async function memoryDemo(db, options = {}) {
  const { log = console.log } = options;
  const collection = db.collection(BIG_COLLECTION);
  log('=== Сравнение памяти: toArray() vs курсор ===');
  log(`Документов в ${BIG_COLLECTION}: ${await collection.countDocuments()}`);
  return runToArrayOom(collection, log);
}

function buildLookupPipeline() {
  return [
    { $group: { _id: '$group_name', students: { $sum: 1 }, avgGrade: { $avg: '$grade' } } },
    {
      $lookup: {
        from: GROUPS_COLLECTION,
        localField: '_id',
        foreignField: 'name',
        as: 'group',
      },
    },
    { $unwind: { path: '$group', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        group_name: '$_id',
        students: 1,
        avgGrade: { $round: ['$avgGrade', 2] },
        curator: '$group.curator',
      },
    },
    { $sort: { group_name: 1 } },
  ];
}

async function lookupDemo(db, options = {}) {
  const { log = console.log } = options;
  const collection = db.collection(BIG_COLLECTION);
  log('=== $lookup: JOIN с коллекцией groups ===');
  const lookup = await collection.aggregate(buildLookupPipeline()).toArray();
  for (const row of lookup) {
    log(`{ group_name: "${row.group_name}", students: ${row.students}, avgGrade: ${row.avgGrade}, curator: "${row.curator || '—'}" }`);
  }
  return { lookup };
}

async function aggregationDemo(db, options = {}) {
  const { log = console.log } = options;
  const collection = db.collection(BIG_COLLECTION);
  log('=== Агрегации ===');

  const byGroup = await collection.aggregate([
    { $group: { _id: '$group_name', avgGrade: { $avg: '$grade' }, students: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]).toArray();
  log('Средний балл по группам:');
  for (const row of byGroup) {
    log(`${row._id}: ${round(row.avgGrade, 2)} (студентов: ${row.students})`);
  }

  const byCourse = await collection.aggregate([
    { $group: { _id: '$course', students: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]).toArray();
  log('Количество по курсам:');
  for (const row of byCourse) log(`${row._id} курс: ${row.students}`);

  const top = await collection.aggregate([
    { $sort: { grade: -1, name: 1 } },
    { $limit: 10 },
    { $project: { _id: 0, name: 1, group_name: 1, grade: 1 } },
  ]).toArray();
  log('Топ-10 студентов по оценке:');
  for (const row of top) log(`${row.grade} — ${row.name} (${row.group_name})`);

  const lookup = await collection.aggregate(buildLookupPipeline()).toArray();
  log('$lookup (JOIN с groups):');
  for (const row of lookup) {
    log(`{ group_name: "${row.group_name}", students: ${row.students}, avgGrade: ${row.avgGrade}, curator: "${row.curator || '—'}" }`);
  }
  return { byGroup, byCourse, top, lookup };
}

async function indexesDemo(db, options = {}) {
  const { log = console.log, count = BIG_COUNT } = options;
  const collection = db.collection(BIG_COLLECTION);
  log('=== Индексы ===');
  const targetEmail = `s${String(Math.floor(count / 2)).padStart(7, '0')}@student.example`;

  const existing = await collection.indexes();
  if (existing.some((index) => index.name === 'email_1')) {
    await collection.dropIndex('email_1');
    log('Индекс email_1 удалён для сравнения');
  }

  const without = await collection.find({ email: targetEmail }).explain('executionStats');
  const withoutStats = without.executionStats;
  log('explain() без индекса:');
  log(`stage: ${findWinningStage(without.queryPlanner.winningPlan)}`);
  log(`executionTimeMillis: ${withoutStats.executionTimeMillis}`);
  log(`totalDocsExamined: ${withoutStats.totalDocsExamined}`);

  await collection.createIndex({ group_name: 1 }, { name: 'group_name_1' });
  log('✔ Создан индекс: group_name_1');
  await collection.createIndex({ group_name: 1, grade: -1 }, { name: 'group_name_1_grade_-1' });
  log('✔ Создан индекс: group_name_1_grade_-1');
  await collection.createIndex({ email: 1 }, { name: 'email_1', unique: true });
  log('✔ Создан уникальный индекс: email_1');

  const withIndex = await collection.find({ email: targetEmail }).explain('executionStats');
  const withStats = withIndex.executionStats;
  log('explain() с индексом:');
  log(`stage: ${findWinningStage(withIndex.queryPlanner.winningPlan)}`);
  log(`executionTimeMillis: ${withStats.executionTimeMillis}`);
  log(`totalDocsExamined: ${withStats.totalDocsExamined}`);

  const speedup = withStats.executionTimeMillis > 0
    ? round(withoutStats.executionTimeMillis / withStats.executionTimeMillis, 1)
    : null;
  if (speedup) {
    log(`✔ Ускорение в ${speedup} раз`);
  } else {
    log(
      `✔ Ускорение: ${withoutStats.executionTimeMillis} мс → <1 мс ` +
      `(документов просмотрено: ${withoutStats.totalDocsExamined} → ${withStats.totalDocsExamined})`,
    );
  }
  return { without: withoutStats, with: withStats, speedup };
}

async function indexesListDemo(db, options = {}) {
  const { log = console.log } = options;
  const collection = db.collection(BIG_COLLECTION);
  log('=== Создание индексов ===');
  await collection.createIndex({ group_name: 1 }, { name: 'group_name_1' });
  log('✔ Создан индекс: group_name_1 ({ group_name: 1 })');
  await collection.createIndex({ group_name: 1, grade: -1 }, { name: 'group_name_1_grade_-1' });
  log('✔ Создан составной индекс: group_name_1_grade_-1 ({ group_name: 1, grade: -1 })');
  await collection.createIndex({ email: 1 }, { name: 'email_1', unique: true });
  log('✔ Создан уникальный индекс: email_1 ({ email: 1 }, unique: true)');
  await collection.createIndex({ name: 'text' }, { name: 'name_text' });
  log('✔ Создан текстовый индекс: name_text ({ name: "text" })');
  const indexes = await collection.indexes();
  log(`Всего индексов: ${indexes.length}`);
  for (const index of indexes) {
    const flags = index.unique ? ' unique' : '';
    log(`  ${index.name}: ${JSON.stringify(index.key)}${flags}`);
  }
  return { indexes };
}

async function textSearchDemo(db, options = {}) {
  const { log = console.log } = options;
  const collection = db.collection(BIG_COLLECTION);
  log('=== Текстовый поиск ===');
  await collection.createIndex({ name: 'text' }, { name: 'name_text' });
  log('Создан текстовый индекс: name_text');

  const query = 'Иван';
  const found = await collection.countDocuments({ $text: { $search: query } });
  log(`find({ $text: { $search: "${query}" } }):`);
  log(`Найдено: ${found} документов`);
  const top = await collection
    .find(
      { $text: { $search: query } },
      {
        projection: {
          score: { $meta: 'textScore' },
          name: 1,
          group_name: 1,
          grade: 1,
        },
      },
    )
    .sort({ score: { $meta: 'textScore' } })
    .limit(5)
    .toArray();
  top.forEach((row, index) => {
    log(`Топ-${index + 1}: score=${round(row.score, 2)}, name="${row.name}", group=${row.group_name}, grade=${row.grade}`);
  });
  return { found, top };
}

async function prepareDemo(db, options = {}) {
  const { count = BIG_COUNT, log = console.log } = options;
  await ensureGroups(db, log);
  return ensureBigCollection(db, { count, log });
}

function parseSection(argv) {
  const raw = argv.find((arg) => arg.startsWith('--section='));
  if (raw) return raw.split('=')[1];
  const index = argv.indexOf('--section');
  if (index >= 0 && argv[index + 1]) return argv[index + 1];
  return 'all';
}

async function runSection(section, db, options = {}) {
  const { log = console.log, count = BIG_COUNT } = options;
  switch (section) {
    case 'prepare':
      return prepareDemo(db, { count, log });
    case 'cursor':
      await prepareDemo(db, { count, log: () => {} });
      return iterateCursorDemo(db, { log });
    case 'memory':
      await prepareDemo(db, { count, log: () => {} });
      return memoryDemo(db, { log });
    case 'aggregations':
      await prepareDemo(db, { count, log: () => {} });
      return aggregationDemo(db, { log });
    case 'lookup':
      await prepareDemo(db, { count, log: () => {} });
      return lookupDemo(db, { log });
    case 'indexes':
      await prepareDemo(db, { count, log: () => {} });
      return indexesDemo(db, { log, count });
    case 'indexes-create':
      await prepareDemo(db, { count, log: () => {} });
      return indexesListDemo(db, { log });
    case 'text':
      await prepareDemo(db, { count, log: () => {} });
      return textSearchDemo(db, { log });
    case 'all': {
      await prepareDemo(db, { count, log });
      const results = {};
      results.cursor = await iterateCursorDemo(db, { log });
      results.memory = await memoryDemo(db, { log });
      results.aggregations = await aggregationDemo(db, { log });
      results.indexes = await indexesDemo(db, { log, count });
      results.text = await textSearchDemo(db, { log });
      return results;
    }
    default:
      throw new Error(`Неизвестная секция: ${section}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--toarray-child') {
    await runToArrayChild();
    return;
  }
  const section = parseSection(args);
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
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  BIG_COLLECTION,
  GROUPS_COLLECTION,
  BIG_COUNT,
  BIG_BATCH,
  CURSOR_LIMIT,
  ensureGroups,
  ensureBigCollection,
  iterateCursorDemo,
  runToArrayOom,
  estimateDocumentSize,
  memoryDemo,
  aggregationDemo,
  buildLookupPipeline,
  lookupDemo,
  indexesDemo,
  indexesListDemo,
  textSearchDemo,
  prepareDemo,
  parseSection,
  runSection,
  main,
};
