'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { MongoClient } = require('mongodb');
const User = require('../../src/models/user');
const LoginAttempt = require('../../src/models/login-attempt');
const { runMigrations } = require('../../migrations/runner');

const uriFile = path.join(os.tmpdir(), 'lab24-jest-mongo-uri.json');
let counter = 0;

function getTestMongoUri() {
  if (process.env.LAB24_TEST_URI) return process.env.LAB24_TEST_URI;
  if (fs.existsSync(uriFile)) {
    const { uri } = JSON.parse(fs.readFileSync(uriFile, 'utf8'));
    if (uri) return uri;
  }
  throw new Error('Тестовый MongoDB не запущен: нет LAB24_TEST_URI и файла с URI');
}

async function createTestContext(prefix = 'test') {
  const uri = getTestMongoUri();
  // В песочнице Jest динамический import('os') драйвера MongoDB недоступен,
  // поэтому передаём os-адаптер явно.
  const client = new MongoClient(uri, { runtimeAdapters: { os } });
  await client.connect();
  counter += 1;
  const dbName = `lab24_${prefix}_${process.pid}_${Date.now()}_${counter}`.replace(/[^a-zA-Z0-9_]/g, '_');
  const db = client.db(dbName);
  User.setCollection(db.collection('users'));
  LoginAttempt.setCollection(db.collection('login_attempts'));
  await runMigrations(db);
  return {
    client,
    db,
    dbName,
    uri,
    async cleanup() {
      try {
        await db.dropDatabase();
      } finally {
        await client.close();
      }
    },
  };
}

async function createApiContext(prefix = 'api', options = {}) {
  const context = await createTestContext(prefix);
  if (options.seed) {
    const { seedDatabase } = require('../../scripts/seed');
    await seedDatabase(context.db, { bcryptRounds: options.bcryptRounds || 4 });
  }
  return context;
}

module.exports = {
  getTestMongoUri,
  createTestContext,
  createApiContext,
};
