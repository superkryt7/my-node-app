'use strict';

const { connect } = require('../lib/mongo');
const { getAppConfig } = require('../lib/config');
const { StudentModel } = require('../task5/models/student-model');
const { buildApplication } = require('../task5/app');
const { createInstrumentedDb } = require('../task5/middleware/database');
const { CacheService } = require('../task5/services/cache-service');
const { MetricsService } = require('../task5/services/metrics-service');

function captureLog() {
  const lines = [];
  const log = (...args) => {
    lines.push(args.map((value) => String(value)).join(' '));
  };
  return { lines, log };
}

async function request(baseUrl, method, path, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const response = await fetch(baseUrl + path, init);
  const text = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    parsed = text;
  }
  return { status: response.status, headers: response.headers, body: parsed };
}

async function waitFor(check, options = {}) {
  const { timeout = 6000, interval = 50 } = options;
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  return false;
}

async function dropCollection(db, name) {
  await db.collection(name).drop().catch((error) => {
    if (error.codeName !== 'NamespaceNotFound') throw error;
  });
}

async function startTestApp(options = {}) {
  const { collectionName = 'students_test' } = options;
  const appConfig = getAppConfig();
  const { client } = await connect(appConfig.mongo);
  const rawDb = client.db(appConfig.mongo.database);
  await dropCollection(rawDb, collectionName);

  const model = new StudentModel({ collectionName });
  await model.ensureCollection(rawDb);
  await model.ensureIndexes(rawDb);

  const metrics = new MetricsService();
  const db = createInstrumentedDb(rawDb, { metrics, log: () => {}, group: '478' });
  const cache = new CacheService({ ttlMs: 60000 });
  const built = buildApplication({
    db,
    cache,
    metrics,
    log: () => {},
    requestLogging: true,
    config: appConfig,
    collectionName,
  });
  const server = await new Promise((resolve) => {
    const instance = built.app.listen(0, () => resolve(instance));
  });
  const url = `http://127.0.0.1:${server.address().port}`;

  return {
    url,
    rawDb,
    client,
    db,
    cache,
    metrics,
    built,
    model,
    collectionName,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await dropCollection(rawDb, collectionName);
      await client.close();
    },
  };
}

module.exports = {
  captureLog,
  request,
  waitFor,
  dropCollection,
  startTestApp,
};
