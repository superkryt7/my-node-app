'use strict';

const fs = require('fs');
const path = require('path');

function loadMigrations(migrationsDir = __dirname) {
  return fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.js') && file !== 'runner.js')
    .sort()
    .map((file) => {
      const migration = require(path.join(migrationsDir, file));
      if (!migration || typeof migration.id !== 'string' || typeof migration.up !== 'function') {
        throw new Error(`Некорректная миграция: ${file}`);
      }
      return migration;
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

async function runMigrations(db, options = {}) {
  const migrations = options.migrations || loadMigrations();
  const targetLogger = options.logger;
  const collection = db.collection('migrations');
  const applied = [];
  for (const migration of migrations) {
    const existing = await collection.findOne({ _id: migration.id });
    if (existing) {
      if (targetLogger) targetLogger.info(`[MIGRATE] Пропущена применённая миграция: ${migration.id}`);
      continue;
    }
    await migration.up(db);
    const record = {
      _id: migration.id,
      name: migration.name || migration.id,
      applied_at: new Date(),
    };
    await collection.insertOne(record);
    applied.push(migration.id);
    if (targetLogger) targetLogger.info(`[MIGRATE] Применена миграция: ${migration.id} — ${record.name}`);
  }
  return applied;
}

async function main() {
  const { MongoClient } = require('mongodb');
  const { getConfig, getClientOptions } = require('../src/config');
  const { logger } = require('../src/utils/logger');
  const config = getConfig();
  const client = new MongoClient(config.mongo.uri, getClientOptions(config));
  try {
    await client.connect();
    const db = client.db(config.mongo.database);
    await db.command({ ping: 1 });
    const applied = await runMigrations(db, { logger });
    logger.info(`[MIGRATE] Готово. Применено новых миграций: ${applied.length}`);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[MIGRATE] Ошибка:', error.message);
    process.exit(1);
  });
}

module.exports = {
  loadMigrations,
  runMigrations,
};
