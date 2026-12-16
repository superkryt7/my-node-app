'use strict';

const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const config = require('./config');
const { createDatabaseMiddleware } = require('./middleware/database');
const { createErrorHandler } = require('./middleware/error-handler');
const { createRequestLogger } = require('./middleware/request-logger');
const { createCacheMiddleware } = require('./middleware/cache');
const { CacheService } = require('./services/cache-service');
const { MetricsService } = require('./services/metrics-service');
const { StudentModel, STUDENT_COLLECTION } = require('./models/student-model');
const { StudentDAO } = require('./dao/student-dao');
const { StudentService } = require('./services/student-service');
const { createStudentController } = require('./controllers/student-controller');
const { createMonitoringController } = require('./controllers/monitoring-controller');
const { createRoutes } = require('./routes');

function buildApplication(options = {}) {
  const {
    db,
    cache = new CacheService({ ttlMs: config.cacheTtlMs }),
    metrics = new MetricsService(),
    log = console.log,
    bodyLimit = config.bodyLimit,
    requestLogging = true,
    config: appConfig = config,
    collectionName = STUDENT_COLLECTION,
  } = options;
  if (!db) throw new Error('buildApplication требует db (обёртку MongoDB)');

  const studentModel = new StudentModel({ collectionName });
  const studentDao = new StudentDAO({ db, collectionName });
  const studentService = new StudentService({ dao: studentDao });

  const controllers = {
    students: createStudentController({ studentService, cache }),
    monitoring: createMonitoringController({ cache, metrics, config: appConfig }),
  };

  const app = new Koa();
  if (requestLogging) app.use(createRequestLogger({ log, metrics }));
  app.use(createErrorHandler({ log }));
  app.use(createDatabaseMiddleware(db));
  app.use(bodyParser({
    enableTypes: ['json'],
    jsonLimit: bodyLimit,
    strict: true,
  }));
  app.use(createCacheMiddleware(cache));
  createRoutes(controllers)(app);

  return {
    app,
    cache,
    metrics,
    dao: studentDao,
    services: { studentService },
    models: { studentModel },
  };
}

module.exports = { buildApplication };
