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
const { StudentModel } = require('./models/student-model');
const { GroupModel } = require('./models/group-model');
const { StudentService } = require('./services/student-service');
const { GroupService } = require('./services/group-service');
const { createStudentController } = require('./controllers/student-controller');
const { createGroupController } = require('./controllers/group-controller');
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
  } = options;
  if (!db) throw new Error('buildApplication требует db (пул/обёртку БД)');

  const studentModel = new StudentModel();
  const groupModel = new GroupModel();
  const studentService = new StudentService({ db, studentModel, groupModel });
  const groupService = new GroupService({ db, groupModel, studentService });

  const controllers = {
    students: createStudentController({ studentService, cache }),
    groups: createGroupController({ groupService, cache }),
    monitoring: createMonitoringController({ cache, metrics }),
  };

  const app = new Koa();
  app.use(createErrorHandler({ log }));
  if (requestLogging) app.use(createRequestLogger(log));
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
    services: { studentService, groupService },
    models: { studentModel, groupModel },
  };
}

module.exports = { buildApplication };
