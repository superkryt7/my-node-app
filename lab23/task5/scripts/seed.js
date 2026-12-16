'use strict';

const { connect } = require('../../lib/mongo');
const { getMongoConfig } = require('../../lib/config');
const { buildSeedStudents } = require('../../lib/seed-students');
const { StudentModel } = require('../models/student-model');

const BATCH = 50;

async function seed(options = {}) {
  const { count = 100, reset = true, log = console.log } = options;
  const config = getMongoConfig();
  const { client } = await connect(config);
  try {
    const db = client.db(config.database);
    const model = new StudentModel();
    await model.ensureCollection(db);
    const indexes = await model.ensureIndexes(db);
    log(`База данных: ${config.database}`);
    log(`Индексы: ${indexes.filter((name) => name !== '_id_').join(', ')}`);

    const collection = db.collection(model.collectionName);
    if (reset) {
      const deleted = await collection.deleteMany({});
      log(`Удалено старых документов: ${deleted.deletedCount}`);
    }
    const students = buildSeedStudents(count);
    for (let start = 0; start < students.length; start += BATCH) {
      const batch = students.slice(start, start + BATCH);
      await collection.insertMany(batch, { ordered: true });
    }
    const byGroup = {};
    for (const student of students) {
      byGroup[student.group_name] = (byGroup[student.group_name] || 0) + 1;
    }
    log(`✔ Загружено студентов: ${students.length}`);
    for (const [group, value] of Object.entries(byGroup)) {
      log(`  группа ${group}: ${value}`);
    }
    log(`Всего в коллекции: ${await collection.countDocuments()}`);
    return { inserted: students.length, byGroup };
  } finally {
    await client.close();
  }
}

function parseArgs(argv) {
  const options = {};
  const raw = argv.find((arg) => arg.startsWith('--count='));
  if (raw) options.count = Number(raw.split('=')[1]);
  if (argv.includes('--keep')) options.reset = false;
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await seed(options);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

module.exports = { seed, parseArgs, main };
