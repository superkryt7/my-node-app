/**
 * Сборка Koa-приложения: middleware и маршруты.
 * Приложение экспортируется без запуска сервера, чтобы его
 * можно было использовать в тестах.
 */

const Koa = require('koa');
const bodyParser = require('koa-bodyparser');

const errorHandler = require('./middleware/error-handler');
const logger = require('./middleware/logger');
const HttpError = require('./utils/http-error');

const pagesRouter = require('./routes/pages');
const usersRouter = require('./routes/users');
const studentsRouter = require('./routes/students');

const app = new Koa();

// Порядок важен: обработчик ошибок должен быть самым внешним.
app.use(errorHandler);
app.use(logger);
app.use(bodyParser());

app.use(pagesRouter.routes()).use(pagesRouter.allowedMethods());
app.use(usersRouter.routes()).use(usersRouter.allowedMethods());
app.use(studentsRouter.routes()).use(studentsRouter.allowedMethods());

// Если ни один маршрут не совпал — 404.
app.use((ctx) => {
  throw new HttpError(404, `Маршрут ${ctx.method} ${ctx.path} не найден`);
});

module.exports = app;
