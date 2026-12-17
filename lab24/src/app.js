'use strict';

const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const { getConfig } = require('./config');
const { logger } = require('./utils/logger');
const { NotFoundError } = require('./utils/errors');
const groupHeaderMiddleware = require('./middleware/group');
const { koaHelmet, createCorsMiddleware } = require('./middleware/security');
const { createRequestLogger } = require('./middleware/logger');
const { createErrorMiddleware } = require('./middleware/error');
const { createRateLimit } = require('./middleware/rateLimit');
const dbMiddleware = require('./middleware/db');
const { createAuthMiddleware } = require('./middleware/auth');
const { createMetrics } = require('./middleware/metrics');
const { avatarUpload } = require('./middleware/upload');
const { createUploadsMiddleware } = require('./middleware/staticFiles');
const { createApiRouter } = require('./routes');
const { createMonitoringController } = require('./controllers/monitoringController');

function createApp(options = {}) {
  const config = options.config || getConfig();
  const db = options.db || null;
  const app = new Koa();
  app.proxy = Boolean(options.proxy);

  const appLogger = options.logger || logger;
  const metrics = options.metrics || createMetrics();
  const router = createApiRouter({
    authMiddleware: options.authMiddleware || createAuthMiddleware(options.tokenService),
    avatarUpload: options.avatarUpload || avatarUpload,
    monitoringController: createMonitoringController({
      config,
      registry: metrics.registry,
      getSpec: options.getSpec,
    }),
  });

  app.use(groupHeaderMiddleware(config.group));
  app.use(koaHelmet());
  app.use(createCorsMiddleware(config.corsOrigins));
  app.use(createRequestLogger(appLogger));
  app.use(metrics.middleware());
  app.use(createErrorMiddleware(appLogger));
  app.use(
    createRateLimit({
      windowMs: config.rateLimit.windowMs,
      max: config.rateLimit.max,
      logger: appLogger,
      ...(options.rateLimit || {}),
    }),
  );
  app.use(dbMiddleware(db, options.mongoClient || null));
  app.use(
    bodyParser({
      enableTypes: ['json', 'form'],
      jsonLimit: config.bodyLimit,
      formLimit: config.bodyLimit,
    }),
  );
  app.use(createUploadsMiddleware(config.uploadsDir));
  app.use(router.routes());
  app.use(async () => {
    throw new NotFoundError('Not Found');
  });

  app.config = config;
  app.db = db;
  app.router = router;
  app.metrics = metrics;
  return app;
}

module.exports = {
  createApp,
};
