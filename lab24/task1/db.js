'use strict';

const { MongoClient } = require('mongodb');
const { getConfig, getClientOptions } = require('../src/config');

// Задание 1 использует собственную БД lab24_478_task1, чтобы базовый CRUD
// не пересекался с основной БД API (lab24_478) и её коллекцией users.
const DEFAULT_TASK1_DB = 'lab24_478_task1';

function getTask1Database() {
  return process.env.LAB24_TASK1_DB || DEFAULT_TASK1_DB;
}

async function connectDb(overrides = {}) {
  const config = getConfig({
    ...overrides,
    mongo: { database: getTask1Database(), ...(overrides.mongo || {}) },
  });
  const client = new MongoClient(config.mongo.uri, getClientOptions(config));
  await client.connect();
  const db = client.db(config.mongo.database);
  await db.command({ ping: 1 });
  return { client, db, config };
}

async function closeDb(client) {
  if (client) await client.close();
}

module.exports = {
  DEFAULT_TASK1_DB,
  getTask1Database,
  connectDb,
  closeDb,
};
