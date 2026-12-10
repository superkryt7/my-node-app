/**
 * Сборка Express-приложения (задания 1-5).
 * Приложение экспортируется без запуска сервера, чтобы его
 * можно было использовать в автотестах.
 */

const express = require('express');
const compression = require('compression');
const swaggerUi = require('swagger-ui-express');

const swaggerSpec = require('./swagger');
const logger = require('./middleware/logger');
const rateLimiter = require('./middleware/rate-limiter');
const errorHandler = require('./middleware/error-handler');
const HttpError = require('./utils/http-error');

const pagesRouter = require('./routes/pages');
const booksRouter = require('./routes/books');
const authRouter = require('./routes/auth');
const adminRouter = require('./routes/admin');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', true);

// Сжатие ответов: gzip/deflate в зависимости от Accept-Encoding.
app.use(compression({ threshold: 0 }));

// Парсеры тела запроса: JSON и CSV-текст для импорта.
app.use(express.json({ limit: '2mb' }));
app.use(express.text({ type: ['text/csv', 'text/plain'], limit: '2mb' }));

// Логирование и ограничение скорости запросов.
app.use(logger);
app.use(rateLimiter);

// Интерактивная документация Swagger.
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: 'ЛР16 — API библиотеки',
  })
);

app.get('/api-docs.json', (req, res) => {
  res.json(swaggerSpec);
});

// Маршруты приложения.
app.use(pagesRouter);
app.use('/api/books', booksRouter);
app.use('/auth', authRouter);
app.use('/api/admin', adminRouter);

// 404 для всех остальных маршрутов.
app.use((req, res, next) => {
  next(new HttpError(404, `Маршрут ${req.method} ${req.path} не найден`));
});

// Централизованный обработчик ошибок — всегда последний.
app.use(errorHandler);

module.exports = app;
