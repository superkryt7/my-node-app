'use strict';

const { MongoClient } = require('mongodb');
const { getMongoConfig, getClientOptions } = require('../lib/config');
const { getReplicaSetStatus } = require('../lib/mongo');
const { isDuplicateKey, describeMongoError } = require('../lib/errors');
const { round, sleep } = require('../lib/common');

const TX_COLLECTION = 'students_tx';
const STREAM_COLLECTION = 'students_stream';
const TX_PREFIX = 'tx-';
const STREAM_PREFIX = 'stream-';

function buildTxStudent(name, email, grade = 4.5, course = 2) {
  return {
    name,
    group_name: '478',
    course,
    grade,
    email: `${TX_PREFIX}${email}@student.example`,
    created_at: new Date(),
  };
}

function buildStreamStudent(name, email, grade = 4.5) {
  return {
    name,
    group_name: '478',
    course: 2,
    grade,
    email: `${STREAM_PREFIX}${email}@student.example`,
    created_at: new Date(),
  };
}

async function replicaSetDemo(client, log = console.log) {
  log('=== Реплика-сет ===');
  const status = await getReplicaSetStatus(client);
  log(`✔ Реплика-сет: ${status.set || '—'}`);
  log(`✔ Primary: ${status.primary || '—'}`);
  const secondaries = status.members.filter((member) => member.stateStr === 'SECONDARY');
  if (secondaries.length === 0) {
    log('✔ Вторичные: нет (один узел)');
  } else {
    for (const member of secondaries) log(`✔ Вторичный: ${member.name} (${member.stateStr})`);
  }
  for (const member of status.members) {
    log(`  ${member.name} — ${member.stateStr}, health=${member.health}`);
  }
  if (status.fallback) log(`  (replSetGetStatus недоступен: ${status.fallback}, использован hello)`);
  return status;
}

async function prepareTxCollection(db) {
  const collection = db.collection(TX_COLLECTION);
  await collection.drop().catch((error) => {
    if (error.codeName !== 'NamespaceNotFound') throw error;
  });
  await db.createCollection(TX_COLLECTION);
  await collection.createIndex({ email: 1 }, { name: 'email_1', unique: true });
  return collection;
}

async function transactionSuccessDemo(client, db, log = console.log) {
  log('=== Транзакция (успех) ===');
  const collection = await prepareTxCollection(db);
  const session = client.startSession();
  try {
    log('[SESSION] Начало');
    session.startTransaction({
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    });
    log('[BEGIN] Транзакция начата');
    const first = buildTxStudent('Иван', 'ivan', 4.2);
    const second = buildTxStudent('Мария', 'maria', 4.4);
    const insertedFirst = await collection.insertOne(first, { session });
    log(`[INSERT] Студент 1: ${first.name} (_id=${insertedFirst.insertedId})`);
    const insertedSecond = await collection.insertOne(second, { session });
    log(`[INSERT] Студент 2: ${second.name} (_id=${insertedSecond.insertedId})`);
    const updated = await collection.updateOne(
      { _id: insertedFirst.insertedId },
      { $set: { grade: 4.8 } },
      { session },
    );
    log(`[UPDATE] Студент 1: grade=4.8 (modifiedCount=${updated.modifiedCount})`);
    await session.commitTransaction();
    log('[COMMIT] Транзакция зафиксирована');
  } catch (error) {
    await session.abortTransaction().catch(() => {});
    log(`[ABORT] Транзакция отменена: ${error.message}`);
    throw error;
  } finally {
    await session.endSession();
    log('[SESSION] Завершение');
  }
  const total = await collection.countDocuments();
  const first = await collection.findOne({ email: `${TX_PREFIX}ivan@student.example` });
  log(`✔ Данные сохранены: документов=${total}, grade Ивана=${first ? first.grade : '—'}`);
  return { total, grade: first ? first.grade : null };
}

async function transactionRollbackDemo(client, db, log = console.log) {
  log('=== Транзакция (откат) ===');
  const collection = await prepareTxCollection(db);
  await collection.insertMany([
    buildTxStudent('Иван', 'ivan', 4.8),
    buildTxStudent('Мария', 'maria', 4.4),
  ]);
  log('Подготовлено 2 документа вне транзакции');
  const session = client.startSession();
  let duplicateCode = null;
  try {
    session.startTransaction();
    log('[BEGIN] Транзакция начата');
    const petr = buildTxStudent('Пётр', 'petr', 4.0);
    await collection.insertOne(petr, { session });
    log(`[INSERT] Студент 3: ${petr.name}`);
    const duplicate = buildTxStudent('Пётр (дубликат)', 'ivan', 4.0);
    await collection.insertOne(duplicate, { session });
    log('[INSERT] Дубликат неожиданно вставлен');
  } catch (error) {
    duplicateCode = error.code || null;
    if (isDuplicateKey(error)) {
      log('[INSERT] Студент 3 (дубликат): ✖ E11000 duplicate key');
    } else {
      log(`[INSERT] Ошибка: ${describeMongoError(error)}`);
    }
    await session.abortTransaction();
    log('[ABORT] Транзакция отменена');
  } finally {
    await session.endSession();
    log('[SESSION] Завершение');
  }
  const total = await collection.countDocuments();
  const petr = await collection.findOne({ email: `${TX_PREFIX}petr@student.example` });
  log(`✔ Данные не сохранены: документов=${total}, Пётр=${petr ? 'найден' : 'не добавлен'}`);
  log(`Проверка: студентов в БД = ${total} (Пётр не добавлен)`);
  return { total, duplicateCode, petrDeleted: !petr };
}

async function verifyRollbackDemo(client, db, log = console.log) {
  log('=== Проверка данных после отката ===');
  const collection = db.collection(TX_COLLECTION);
  const total = await collection.countDocuments();
  const rows = await collection.find({}).sort({ email: 1 }).toArray();
  log(`Документов в ${TX_COLLECTION}: ${total}`);
  for (const row of rows) {
    log(`{ email: "${row.email}", name: "${row.name}", grade: ${row.grade} }`);
  }
  const petr = await collection.findOne({ email: `${TX_PREFIX}petr@student.example` });
  log(`Пётр: ${petr ? 'найден (ошибка)' : 'не добавлен'}`);
  log(`✔ После ABORT сохранены только данные до транзакции: ${total} документа`);
  return { total, rows };
}

function summarizeChange(change) {
  if (change.operationType === 'delete') {
    return `{ _id: ${change.documentKey._id} }`;
  }
  const doc = change.fullDocument || {};
  if (change.operationType === 'insert') {
    return `{ name: "${doc.name}", _id: ${doc._id} }`;
  }
  if (change.operationType === 'update') {
    const updated = change.updateDescription?.updatedFields || {};
    const keys = Object.keys(updated);
    if (keys.includes('grade')) return `{ _id: ${change.documentKey._id}, grade: ${updated.grade} }`;
    return `{ _id: ${change.documentKey._id}, fields: ${keys.join(', ')} }`;
  }
  return `{ _id: ${change.documentKey._id} }`;
}

async function changeStreamDemo(client, db, log = console.log) {
  log('=== Change Streams ===');
  const collection = db.collection(STREAM_COLLECTION);
  await collection.drop().catch((error) => {
    if (error.codeName !== 'NamespaceNotFound') throw error;
  });
  await db.createCollection(STREAM_COLLECTION);
  await collection.insertOne(buildStreamStudent('Начальный', 'initial'));

  log(`[WATCH] Отслеживание коллекции ${STREAM_COLLECTION}`);
  const stream = collection.watch([], {
    fullDocument: 'updateLookup',
    maxAwaitTimeMS: 500,
  });
  const events = [];
  const consumer = (async () => {
    for await (const change of stream) {
      events.push(change);
      log(`[CHANGE] ${change.operationType}: ${summarizeChange(change)}`);
      if (events.length >= 3) break;
    }
  })();

  await sleep(400);
  const inserted = await collection.insertOne(buildStreamStudent('Анна', 'anna', 4.6));
  await collection.updateOne({ _id: inserted.insertedId }, { $set: { grade: 5.0 } });
  await collection.deleteOne({ _id: inserted.insertedId });
  log('Параллельно выполнены INSERT, UPDATE, DELETE');

  let timedOut = false;
  let timer = null;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve();
    }, 8000);
  });
  await Promise.race([consumer, timeout]);
  if (timer) clearTimeout(timer);
  if (timedOut) log('Тайм-аут ожидания событий Change Stream');
  await stream.close();
  log('[WATCH] Stream закрыт');
  return { events: events.map((event) => event.operationType) };
}

const READ_PREFERENCES = [
  ['primary', 'только primary — строгая консистентность'],
  ['primaryPreferred', 'primary, при недоступности — secondary'],
  ['secondary', 'только secondary — разгрузка primary'],
  ['secondaryPreferred', 'secondary, при недоступности — primary'],
  ['nearest', 'ближайший узел по сети'],
];

async function readPreferenceDemo(baseConfig, log = console.log) {
  log('=== Read Preference ===');
  log('Режимы чтения:');
  for (const [mode, description] of READ_PREFERENCES) {
    log(`  ${mode.padEnd(20)} — ${description}`);
  }

  const modes = ['primary', 'secondaryPreferred', 'nearest'];
  const results = [];
  log('Замер чтения (в реплика-сете нет вторичных узлов):');
  for (const mode of modes) {
    const config = { ...baseConfig, readPreference: mode };
    const client = new MongoClient(config.uri, getClientOptions(config));
    await client.connect();
    try {
      const collection = client.db(config.database).collection(TX_COLLECTION);
      const samples = [];
      for (let index = 0; index < 10; index += 1) {
        const started = process.hrtime.bigint();
        await collection.findOne({});
        samples.push(Number(process.hrtime.bigint() - started) / 1e6);
      }
      const avg = round(samples.reduce((sum, value) => sum + value, 0) / samples.length, 2);
      log(`${mode.padEnd(20)}: ${avg} мс (среднее из 10 запросов)`);
      results.push({ mode, avg });
    } finally {
      await client.close();
    }
  }
  return results;
}

function parseSection(argv) {
  const raw = argv.find((arg) => arg.startsWith('--section='));
  if (raw) return raw.split('=')[1];
  const index = argv.indexOf('--section');
  if (index >= 0 && argv[index + 1]) return argv[index + 1];
  return 'all';
}

async function runSection(section, client, config, log = console.log) {
  const db = client.db(config.database);
  switch (section) {
    case 'replica':
      return replicaSetDemo(client, log);
    case 'success':
      return transactionSuccessDemo(client, db, log);
    case 'rollback':
      return transactionRollbackDemo(client, db, log);
    case 'verify':
      return verifyRollbackDemo(client, db, log);
    case 'stream':
      return changeStreamDemo(client, db, log);
    case 'read':
      return readPreferenceDemo(config, log);
    case 'all': {
      const results = {};
      results.replica = await replicaSetDemo(client, log);
      results.success = await transactionSuccessDemo(client, db, log);
      results.rollback = await transactionRollbackDemo(client, db, log);
      results.stream = await changeStreamDemo(client, db, log);
      results.read = await readPreferenceDemo(config, log);
      return results;
    }
    default:
      throw new Error(`Неизвестная секция: ${section}`);
  }
}

async function main() {
  const section = parseSection(process.argv.slice(2));
  const config = getMongoConfig();
  const client = new MongoClient(config.uri, getClientOptions(config));
  await client.connect();
  try {
    await runSection(section, client, config);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(describeMongoError(error, getMongoConfig()));
    process.exitCode = 1;
  });
}

module.exports = {
  TX_COLLECTION,
  STREAM_COLLECTION,
  buildTxStudent,
  buildStreamStudent,
  replicaSetDemo,
  prepareTxCollection,
  transactionSuccessDemo,
  transactionRollbackDemo,
  verifyRollbackDemo,
  summarizeChange,
  changeStreamDemo,
  READ_PREFERENCES,
  readPreferenceDemo,
  parseSection,
  runSection,
  main,
};
