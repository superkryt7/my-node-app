'use strict';

const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const config = require('./config');
const { connect } = require('../lib/mongo');
const { createInstrumentedDb } = require('./middleware/database');
const { MetricsService } = require('./services/metrics-service');
const { CacheService } = require('./services/cache-service');
const { StudentModel } = require('./models/student-model');
const { buildApplication } = require('./app');
const { createChangeStream } = require('./streams/change-stream');
const { GROUP } = require('../lib/common');

function createFileLogger(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, '', 'utf8');
  return (line) => {
    console.log(line);
    fs.appendFileSync(filePath, `${line}\n`, 'utf8');
  };
}

function listenHttp(app, port) {
  return new Promise((resolve, reject) => {
    const instance = app.listen(port);
    instance.once('listening', () => resolve(instance));
    instance.once('error', reject);
  });
}

function listenWebSocket(wss) {
  return new Promise((resolve, reject) => {
    wss.once('listening', resolve);
    wss.once('error', reject);
  });
}

async function createServer(options = {}) {
  const appConfig = options.config || config;
  const logFile = options.logFile ||
    process.env.MONGO_LOG_FILE ||
    path.join(__dirname, 'logs', 'queries.log');
  const log = options.log || createFileLogger(logFile);

  const { client } = await connect(appConfig.mongo);
  const rawDb = client.db(appConfig.mongo.database);
  const studentModel = new StudentModel({ collectionName: options.collectionName });
  await studentModel.ensureCollection(rawDb);
  log(`[INFO] MongoDB подключена: ${rawDb.databaseName}`);

  const metrics = new MetricsService();
  const db = options.db || createInstrumentedDb(rawDb, {
    metrics,
    log,
    group: appConfig.group || GROUP,
  });

  const indexes = await studentModel.ensureIndexes(rawDb);
  log(`[INFO] Индексы созданы: ${indexes.filter((name) => name !== '_id_').join(', ')}`);

  const cache = new CacheService({ ttlMs: appConfig.cacheTtlMs });
  const built = buildApplication({
    db,
    cache,
    metrics,
    log,
    bodyLimit: appConfig.bodyLimit,
    requestLogging: options.requestLogging !== false,
    config: appConfig,
    collectionName: studentModel.collectionName,
  });
  log(`[INFO] Группа: ${appConfig.group || GROUP}`);

  const httpPort = options.port ?? appConfig.port;
  const wsPort = options.wsPort ?? appConfig.wsPort;
  const server = await listenHttp(built.app, httpPort);
  log(`[INFO] Koa-сервер на порту ${server.address().port}`);

  const wss = new WebSocketServer({ port: wsPort });
  await listenWebSocket(wss);
  log(`[INFO] WebSocket на порту ${wss.address().port}`);

  function broadcast(payload) {
    const data = JSON.stringify(payload);
    for (const socket of wss.clients) {
      if (socket.readyState === 1) socket.send(data);
    }
  }

  wss.on('connection', (socket) => {
    log(`[WS] Клиент подключён (всего: ${wss.clients.size})`);
    socket.send(JSON.stringify({
      type: 'welcome',
      service: 'lab23-mongodb-api',
      group: appConfig.group || GROUP,
      database: rawDb.databaseName,
      at: new Date().toISOString(),
    }));
    socket.on('close', () => {
      log(`[WS] Клиент отключён (осталось: ${wss.clients.size})`);
    });
  });

  const changeStream = createChangeStream({
    db,
    collectionName: studentModel.collectionName,
    log,
    onEvent: (change) => {
      broadcast({
        type: 'change',
        operationType: change.operationType,
        documentId: String(change.documentKey._id),
        document: change.fullDocument || null,
        updatedFields: change.updateDescription
          ? change.updateDescription.updatedFields
          : null,
        at: new Date().toISOString(),
      });
    },
  });
  log('[INFO] Change Stream запущен');

  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    await changeStream.close();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
    await client.close();
    log('[INFO] Сервер остановлен');
  }

  return {
    app: built.app,
    server,
    wss,
    db,
    cache,
    metrics,
    client,
    changeStream,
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
