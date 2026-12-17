'use strict';

const fs = require('fs');
const http = require('http');
const https = require('https');
const { MongoClient } = require('mongodb');
const { getConfig, getClientOptions } = require('./config');
const { logger } = require('./utils/logger');
const { createApp } = require('./app');
const User = require('./models/user');
const LoginAttempt = require('./models/login-attempt');
const { runMigrations } = require('../migrations/runner');
const { startNotificationServer } = require('./websocket');

function createHttpServer(app, config) {
  const { keyPath, certPath } = config.https || {};
  if (keyPath && certPath) {
    return https.createServer(
      {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath),
      },
      app.callback(),
    );
  }
  return http.createServer(app.callback());
}

async function startServer(overrides = {}) {
  const config = overrides.config || getConfig();
  if (overrides.port !== undefined) config.port = overrides.port;
  if (overrides.wsPort !== undefined) config.wsPort = overrides.wsPort;
  const appLogger = overrides.logger || logger;
  const client = new MongoClient(config.mongo.uri, getClientOptions(config));
  await client.connect();

  let notificationServer = null;
  try {
    const db = client.db(config.mongo.database);
    await db.command({ ping: 1 });
    appLogger.info('[INFO] MongoDB подключена');
    User.setCollection(db.collection('users'));
    LoginAttempt.setCollection(db.collection('login_attempts'));
    await runMigrations(db, { logger: appLogger });

    if (overrides.notifications !== false) {
      notificationServer = await startNotificationServer({
        db,
        port: config.wsPort,
        host: overrides.wsHost,
        logger: appLogger,
      });
    }

    const app = createApp({
      db,
      mongoClient: client,
      config,
      logger: appLogger,
      ...(overrides.appOptions || {}),
    });
    const server = createHttpServer(app, config);
    await new Promise((resolve, reject) => {
      const onError = (error) => reject(error);
      server.once('error', onError);
      server.listen(config.port, () => {
        server.off('error', onError);
        resolve();
      });
    });
    const address = server.address();
    const actualPort = address && typeof address === 'object' ? address.port : config.port;
    const isHttps = Boolean(config.https && config.https.keyPath && config.https.certPath);
    const scheme = isHttps ? 'https' : 'http';
    appLogger.info(`[INFO] Koa-сервер на порту ${actualPort}`);
    appLogger.info(`[INFO] Группа: ${config.group}`);
    appLogger.info(`[INFO] Swagger: ${scheme}://localhost:${actualPort}/api-docs`);
    appLogger.info(`[INFO] Metrics: ${scheme}://localhost:${actualPort}/metrics`);
    appLogger.info(`[INFO] Health: ${scheme}://localhost:${actualPort}/health`);
    if (notificationServer) {
      appLogger.info(`[INFO] WebSocket: ws://${notificationServer.host}:${notificationServer.port}`);
    }

    let stopped = false;
    async function stop() {
      if (stopped) return;
      stopped = true;
      if (notificationServer) await notificationServer.close();
      await new Promise((resolve) => {
        server.close(() => resolve());
      });
      await client.close();
      appLogger.info('[INFO] Сервер остановлен');
    }

    return {
      app,
      server,
      client,
      db,
      notificationServer,
      config,
      port: actualPort,
      stop,
    };
  } catch (error) {
    if (notificationServer) {
      try {
        await notificationServer.close();
      } catch (closeError) {
        // ignore cleanup errors
      }
    }
    await client.close();
    throw error;
  }
}

if (require.main === module) {
  startServer()
    .then((instance) => {
      let shuttingDown = false;
      const shutdown = async (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        logger.info(`[INFO] Получен сигнал ${signal}, остановка сервера`);
        try {
          await instance.stop();
        } catch (error) {
          logger.error('[ERROR] Ошибка остановки сервера', { error: error.message });
        }
        process.exit(0);
      };
      process.on('SIGINT', () => shutdown('SIGINT'));
      process.on('SIGTERM', () => shutdown('SIGTERM'));
    })
    .catch((error) => {
      console.error('[ERROR] Не удалось запустить сервер:', error.message);
      process.exit(1);
    });
}

module.exports = {
  createHttpServer,
  startServer,
};
