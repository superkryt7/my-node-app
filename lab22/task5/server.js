'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');
const { createPool } = require('./config/database');
const { runMigrations, getAppliedMigrations } = require('./scripts/migrate');
const { createInstrumentedDb } = require('./middleware/database');
const { MetricsService } = require('./services/metrics-service');
const { CacheService } = require('./services/cache-service');
const { buildApplication } = require('./app');
const { GROUP } = require('../lib/common');

function createFileLogger(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, '', 'utf8');
  return (line) => {
    console.log(line);
    fs.appendFileSync(filePath, `${line}\n`, 'utf8');
  };
}

async function createServer(options = {}) {
  const appConfig = options.config || config;
  const logFile = options.logFile ||
    process.env.SQL_LOG_FILE ||
    path.join(__dirname, 'logs', 'queries.log');
  const log = options.log || createFileLogger(logFile);
  const pool = options.pool || createPool(options.dbOverrides || {});

  log(`[INFO] Пул MySQL создан (лимит: ${appConfig.db.connectionLimit})`);
  await runMigrations(pool, { direction: 'up', log: () => {} });
  const applied = await getAppliedMigrations(pool);
  log(`[INFO] Миграции применены: ${applied.length}`);

  const metrics = new MetricsService();
  const db = options.db || createInstrumentedDb(pool, {
    metrics,
    log,
    group: appConfig.group || GROUP,
  });
  const cache = new CacheService({ ttlMs: appConfig.cacheTtlMs });
  const built = buildApplication({
    db,
    cache,
    metrics,
    log,
    bodyLimit: appConfig.bodyLimit,
    requestLogging: options.requestLogging !== false,
  });
  log(`[INFO] Группа: ${appConfig.group || GROUP}`);

  const server = await new Promise((resolve, reject) => {
    const instance = built.app.listen(appConfig.port);
    instance.once('listening', () => resolve(instance));
    instance.once('error', reject);
  });
  log(`[INFO] Koa-сервер запущен на порту ${appConfig.port}`);

  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    await new Promise((resolve) => server.close(resolve));
    await db.end();
    log('[INFO] Сервер остановлен');
  }

  return {
    app: built.app,
    server,
    db,
    cache,
    metrics,
    pool,
    log,
    close,
  };
}

async function main() {
  try {
    const instance = await createServer();
    const shutdown = async () => {
      try {
        await instance.close();
      } finally {
        process.exit(0);
      }
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { createFileLogger, createServer, main };
