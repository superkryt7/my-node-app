/**
 * REST API библиотеки (задания 2, 4, 5).
 *
 * Маршруты чтения по умолчанию открыты, чтобы задания 2-4 можно было
 * проверять без токена. Изменяющие операции защищены JWT, а создание
 * и удаление книг доступно только администраторам. При STRICT_AUTH=true
 * JWT требуется и для чтения.
 */

const express = require('express');
const config = require('../config');
const books = require('../data/books');
const users = require('../data/users');
const HttpError = require('../utils/http-error');
const { validate, bookCreateSchema, bookUpdateSchema, reviewSchema } = require('../utils/validate');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const createCache = require('../middleware/cache');
const { toCsv, parseCsv } = require('../utils/csv');
const { logOperation } = require('../utils/operation-log');

const router = express.Router();
const cache = createCache();
const currentYear = new Date().getFullYear();

// В строгом режиме чтение тоже требует JWT.
const guardRead = config.strictAuth
  ? requireAuth
  : (req, res, next) => next();

/**
 * Разбирает ID из параметра маршрута.
 * @param {string} raw
 * @returns {number}
 */
function parseId(raw) {
  const id = Number(raw);

  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'ID должен быть положительным целым числом');
  }

  return id;
}

/**
 * Читает необязательный целочисленный query-параметр.
 * @param {*} raw
 * @param {string} name
 * @param {{min: number, max: number}} range
 * @returns {number|undefined}
 */
function parseOptionalInt(raw, name, { min, max }) {
  if (raw === undefined) {
    return undefined;
  }

  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new HttpError(400, `Параметр "${name}" должен быть целым числом`);
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(
      400,
      `Параметр "${name}" должен быть целым числом от ${min} до ${max}`
    );
  }

  return value;
}

/**
 * Читает необязательный строковый query-параметр.
 * @param {*} raw
 * @param {string} name
 * @returns {string|undefined}
 */
function parseOptionalString(raw, name) {
  if (raw === undefined) {
    return undefined;
  }

  if (typeof raw !== 'string') {
    throw new HttpError(400, `Параметр "${name}" должен быть строкой`);
  }

  return raw;
}

/**
 * Читает необязательный булев query-параметр.
 * @param {*} raw
 * @param {string} name
 * @returns {boolean|undefined}
 */
function parseOptionalBool(raw, name) {
  if (raw === undefined) {
    return undefined;
  }

  if (raw === 'true') {
    return true;
  }

  if (raw === 'false') {
    return false;
  }

  throw new HttpError(400, `Параметр "${name}" должен быть true или false`);
}

// GET /api/books/search?author=... — поиск книг по автору.
router.get('/search', guardRead, cache, (req, res) => {
  const author = parseOptionalString(req.query.author, 'author');
  const title = parseOptionalString(req.query.title, 'title');
  const genre = parseOptionalString(req.query.genre, 'genre');

  let result = books.list();

  if (author) {
    const needle = author.trim().toLowerCase();
    result = result.filter((book) =>
      book.author.toLowerCase().includes(needle)
    );
  }

  if (title) {
    const needle = title.trim().toLowerCase();
    result = result.filter((book) =>
      book.title.toLowerCase().includes(needle)
    );
  }

  if (genre) {
    const needle = genre.trim().toLowerCase();
    result = result.filter((book) => book.genre.toLowerCase() === needle);
  }

  res.json(result);
});

// GET /api/books/stats — статистика библиотеки.
router.get('/stats', guardRead, cache, (req, res) => {
  res.json({
    ...books.stats(),
    group: config.baseGroup,
    generated: books.getGenerationInfo(),
  });
});

// GET /api/books/available — доступные книги.
router.get('/available', guardRead, cache, (req, res) => {
  res.json(books.listAvailable());
});

// GET /api/books/recommendations?genre=... — рекомендации по жанру.
router.get('/recommendations', guardRead, cache, (req, res) => {
  const genre = parseOptionalString(req.query.genre, 'genre');
  const limit = parseOptionalInt(req.query.limit, 'limit', { min: 1, max: 20 });

  res.json(books.recommendations({ genre, limit }));
});

// GET /api/books/export?format=csv|json — экспорт книг.
router.get('/export', guardRead, (req, res) => {
  const format = String(req.query.format || 'json').toLowerCase();

  if (!['csv', 'json'].includes(format)) {
    throw new HttpError(400, 'Параметр "format" должен быть csv или json');
  }

  const all = books.list();

  if (format === 'csv') {
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="books.csv"');
    res.send(`\uFEFF${toCsv(all)}`);
    return;
  }

  res.set('Content-Disposition', 'attachment; filename="books.json"');
  res.json(all);
});

// POST /api/books/import — импорт книг из CSV (только администратор).
router.post('/import', requireAuth, requireAdmin, (req, res) => {
  let records;

  if (typeof req.body === 'string') {
    records = parseCsv(req.body);
  } else if (Array.isArray(req.body)) {
    records = req.body;
  } else if (req.body && typeof req.body.csv === 'string') {
    records = parseCsv(req.body.csv);
  } else {
    throw new HttpError(
      400,
      'Ожидается CSV-текст (Content-Type: text/csv) или JSON { "csv": "..." }'
    );
  }

  const result = books.importBooks(records);

  cache.clear();
  logOperation('IMPORT_BOOKS', result, req.user.email);

  res.status(result.imported > 0 ? 201 : 200).json(result);
});

// GET /api/books — список книг.
// Без query-параметров возвращается массив (задание 2),
// с параметрами — объект с пагинацией и фильтрами (задание 4).
router.get('/', guardRead, cache, (req, res) => {
  const hasQuery = Object.keys(req.query).length > 0;

  if (!hasQuery) {
    res.json(books.list());
    return;
  }

  const author = parseOptionalString(req.query.author, 'author');
  const genre = parseOptionalString(req.query.genre, 'genre');
  const search = parseOptionalString(req.query.search, 'search');
  const sort = parseOptionalString(req.query.sort, 'sort');
  const year = parseOptionalInt(req.query.year, 'year', {
    min: 1000,
    max: currentYear,
  });
  const yearFrom = parseOptionalInt(req.query.yearFrom, 'yearFrom', {
    min: 1000,
    max: currentYear,
  });
  const yearTo = parseOptionalInt(req.query.yearTo, 'yearTo', {
    min: 1000,
    max: currentYear,
  });
  const limit = parseOptionalInt(req.query.limit, 'limit', {
    min: 1,
    max: 100,
  }) ?? 10;
  const page = parseOptionalInt(req.query.page, 'page', {
    min: 1,
    max: 1_000_000,
  }) ?? 1;
  const available = parseOptionalBool(req.query.available, 'available');

  if (yearFrom !== undefined && yearTo !== undefined && yearFrom > yearTo) {
    throw new HttpError(400, 'Параметр "yearFrom" не может быть больше "yearTo"');
  }

  if (!books.isValidSort(sort)) {
    throw new HttpError(
      400,
      'Параметр "sort" должен быть одним из: id, title, author, year, genre (можно с префиксом -)'
    );
  }

  const result = books.query({
    author,
    year,
    yearFrom,
    yearTo,
    genre,
    search,
    sort,
    available,
    page,
    limit,
  });

  res.json({
    total: result.total,
    page: result.page,
    limit: result.limit,
    pages: result.pages,
    filters: {
      author: author ?? null,
      year: year ?? null,
      yearFrom: yearFrom ?? null,
      yearTo: yearTo ?? null,
      genre: genre ?? null,
      search: search ?? null,
      sort: sort ?? null,
      available: available ?? null,
    },
    books: result.books,
  });
});

// GET /api/books/:id — книга с отзывами.
router.get('/:id', guardRead, cache, (req, res) => {
  const id = parseId(req.params.id);
  const book = books.find(id);

  if (!book) {
    throw new HttpError(404, `Книга с ID ${id} не найдена`);
  }

  res.json(book);
});

// POST /api/books — создание книги (только администратор).
router.post('/', requireAuth, requireAdmin, (req, res) => {
  const data = validate(bookCreateSchema, req.body);
  const book = books.create(data);

  cache.clear();
  logOperation(
    'CREATE_BOOK',
    { id: book.id, title: book.title, author: book.author },
    req.user.email
  );

  res.status(201).json(book);
});

// PUT /api/books/:id — обновление книги.
router.put('/:id', requireAuth, (req, res) => {
  const id = parseId(req.params.id);
  const data = validate(bookUpdateSchema, req.body);
  const book = books.update(id, data);

  if (!book) {
    throw new HttpError(404, `Книга с ID ${id} не найдена`);
  }

  cache.clear();
  logOperation(
    'UPDATE_BOOK',
    { id: book.id, changes: Object.keys(data) },
    req.user.email
  );

  res.json(book);
});

// DELETE /api/books/:id — удаление книги (только администратор).
router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  const book = books.remove(id);

  if (!book) {
    throw new HttpError(404, `Книга с ID ${id} не найдена`);
  }

  cache.clear();
  logOperation(
    'DELETE_BOOK',
    { id: book.id, title: book.title },
    req.user.email
  );

  res.json({
    success: true,
    message: `Книга с ID ${id} удалена`,
    book,
  });
});

// POST /api/books/:id/reviews — добавление отзыва.
router.post('/:id/reviews', requireAuth, (req, res) => {
  const id = parseId(req.params.id);
  const data = validate(reviewSchema, req.body);
  const review = books.addReview(id, {
    user: data.user || req.user.name,
    rating: data.rating,
    comment: data.comment,
  });

  if (!review) {
    throw new HttpError(404, `Книга с ID ${id} не найдена`);
  }

  cache.clear();
  logOperation(
    'ADD_REVIEW',
    { bookId: id, reviewId: review.id, rating: review.rating },
    req.user.email
  );

  res.status(201).json(review);
});

// Экспорт кэша для тестов.
router.cache = cache;
router.users = users;

module.exports = router;
