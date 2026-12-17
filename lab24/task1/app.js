'use strict';

const http = require('http');
const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const { getConfig } = require('../src/config');
const { connectDb, closeDb } = require('./db');
const User = require('./models/user');
const { createUsersRouter } = require('./routes/users');

const DEFAULT_GROUP = '478';

function createErrorMiddleware() {
  return async function errorMiddleware(ctx, next) {
    try {
      await next();
    } catch (error) {
      const status = error.status || 500;
      const body = { error: status >= 500 ? 'Internal server error' : error.message, status };
      if (error.details) body.details = error.details;
      if (status === 400 && error instanceof SyntaxError) {
        body.error = 'Invalid JSON body';
      }
      if (status >= 500) console.error('[ERROR]', error.message);
      ctx.status = status;
      ctx.body = body;
    }
  };
}

async function createApp(db, options = {}) {
  const group = options.group || getConfig().group || DEFAULT_GROUP;
  User.setCollection(db.collection('users'));
  await User.ensureIndexes();

  const app = new Koa();
  app.use(async (ctx, next) => {
    ctx.set('X-Group', group);
    await next();
  });
  app.use(createErrorMiddleware());
  app.use(async (ctx, next) => {
    ctx.db = db;
    await next();
  });
  app.use(bodyParser({ enableTypes: ['json', 'form'] }));
  const router = createUsersRouter();
  app.use(router.routes());
  app.use(async () => {
    const error = new Error('Not Found');
    error.status = 404;
    throw error;
  });
  app.context.db = db;
  app.group = group;
  return app;
}

async function start(overrides = {}) {
  const { client, db, config } = await connectDb();
  if (overrides.group) config.group = overrides.group;
  const app = await createApp(db, { group: config.group || DEFAULT_GROUP });
  const server = http.createServer(app.callback());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, () => resolve());
  });
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : config.port;
  console.log('[INFO] MongoDB подключена');
  console.log(`[INFO] База данных: ${config.mongo.database}`);
  console.log(`[INFO] Koa-сервер на порту ${port}`);
  console.log(`[INFO] Группа: ${app.group}`);

  async function stop() {
    await new Promise((resolve) => {
      server.close(() => resolve());
    });
    await closeDb(client);
  }

  return { app, server, client, db, port, stop };
}

if (require.main === module) {
  start()
    .then((instance) => {
      const shutdown = async () => {
        try {
          await instance.stop();
        } catch (error) {
          console.error('[ERROR]', error.message);
        }
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((error) => {
      console.error('[ERROR] Не удалось запустить сервер:', error.message);
      process.exit(1);
    });
}

module.exports = {
  createApp,
  createErrorMiddleware,
  start,
};
