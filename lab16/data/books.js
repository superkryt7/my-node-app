/**
 * In-memory библиотека книг (задания 2-5).
 *
 * При запуске сервера создаётся 100 книг. Данные генерируются
 * детерминированно на основе номера группы из config.baseGroup,
 * поэтому при каждом запуске библиотека одинаковая.
 */

const config = require('../config');
const HttpError = require('../utils/http-error');

/**
 * Базовый каталог: названия, авторы и жанры.
 */
const BASE_BOOKS = [
  { title: 'Война и мир', author: 'Лев Толстой', genre: 'роман' },
  { title: 'Анна Каренина', author: 'Лев Толстой', genre: 'роман' },
  { title: 'Преступление и наказание', author: 'Фёдор Достоевский', genre: 'роман' },
  { title: 'Идиот', author: 'Фёдор Достоевский', genre: 'роман' },
  { title: 'Братья Карамазовы', author: 'Фёдор Достоевский', genre: 'роман' },
  { title: 'Мастер и Маргарита', author: 'Михаил Булгаков', genre: 'роман' },
  { title: 'Собачье сердце', author: 'Михаил Булгаков', genre: 'повесть' },
  { title: 'Тихий Дон', author: 'Михаил Шолохов', genre: 'роман' },
  { title: 'Доктор Живаго', author: 'Борис Пастернак', genre: 'роман' },
  { title: 'Отцы и дети', author: 'Иван Тургенев', genre: 'роман' },
  { title: 'Обломов', author: 'Иван Гончаров', genre: 'роман' },
  { title: 'Герой нашего времени', author: 'Михаил Лермонтов', genre: 'роман' },
  { title: 'Евгений Онегин', author: 'Александр Пушкин', genre: 'поэма' },
  { title: 'Мёртвые души', author: 'Николай Гоголь', genre: 'поэма' },
  { title: 'Ревизор', author: 'Николай Гоголь', genre: 'комедия' },
  { title: 'Горе от ума', author: 'Александр Грибоедов', genre: 'комедия' },
  { title: 'Вишнёвый сад', author: 'Антон Чехов', genre: 'пьеса' },
  { title: 'Три сестры', author: 'Антон Чехов', genre: 'пьеса' },
  { title: 'На дне', author: 'Максим Горький', genre: 'пьеса' },
  { title: 'Пётр Первый', author: 'Алексей Толстой', genre: 'исторический роман' },
  { title: 'Архипелаг ГУЛАГ', author: 'Александр Солженицын', genre: 'исторический роман' },
  { title: '1984', author: 'Джордж Оруэлл', genre: 'антиутопия' },
  { title: 'Мы', author: 'Евгений Замятин', genre: 'антиутопия' },
  { title: 'Солярис', author: 'Станислав Лем', genre: 'фантастика' },
  { title: 'Пикник на обочине', author: 'Аркадий и Борис Стругацкие', genre: 'фантастика' },
  { title: 'Гарри Поттер и философский камень', author: 'Джоан Роулинг', genre: 'фэнтези' },
  { title: 'Властелин колец', author: 'Джон Толкин', genre: 'фэнтези' },
  { title: 'Дюна', author: 'Фрэнк Герберт', genre: 'фантастика' },
  { title: '451 градус по Фаренгейту', author: 'Рэй Брэдбери', genre: 'антиутопия' },
  { title: 'Маленький принц', author: 'Антуан де Сент-Экзюпери', genre: 'сказка' },
];

const SORT_FIELDS = new Set(['id', 'title', 'author', 'year', 'genre']);

/**
 * Детерминированный генератор псевдослучайных чисел (mulberry32).
 * @param {number} seed
 * @returns {Function}
 */
function createRandom(seed) {
  let state = seed >>> 0;

  return function random() {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Извлекает номер и год из строки группы.
 * Для числовой группы (например, "478") год принимается равным 23.
 * @param {string} group
 * @returns {{number: number, year: number}}
 */
function parseGroup(group) {
  const text = String(group).trim();

  if (/^\d+$/.test(text)) {
    return { number: Number(text), year: 23 };
  }

  const match = text.match(/(\d{2})-(\d{2})$/);

  if (!match) {
    return { number: 1, year: 23 };
  }

  return { number: Number(match[1]), year: Number(match[2]) };
}

/**
 * Вычисляет контрольную цифру ISBN-13.
 * @param {string} first12 - 12 цифр
 * @returns {string} полный 13-значный ISBN
 */
function buildIsbn(first12) {
  let sum = 0;

  for (let index = 0; index < 12; index += 1) {
    const digit = Number(first12[index]);
    sum += digit * (index % 2 === 0 ? 1 : 3);
  }

  const check = (10 - (sum % 10)) % 10;
  return `${first12}${check}`;
}

/**
 * Проверяет контрольную цифру ISBN-13.
 * @param {string} isbn
 * @returns {boolean}
 */
function isValidIsbn(isbn) {
  if (!/^\d{13}$/.test(isbn)) {
    return false;
  }

  return buildIsbn(isbn.slice(0, 12)) === isbn;
}

/**
 * Генерирует книги для библиотеки.
 * @param {number} count
 * @param {number} seed
 * @returns {Array<Object>}
 */
function generateBooks(count, seed) {
  const random = createRandom(seed);
  const books = [];
  const createdAt = '2024-01-01T00:00:00.000Z';

  for (let index = 0; index < count; index += 1) {
    const base = BASE_BOOKS[index % BASE_BOOKS.length];
    const volume = Math.floor(index / BASE_BOOKS.length) + 1;
    const title = volume === 1 ? base.title : `${base.title}. Том ${volume}`;

    const year = 1950 + Math.floor(random() * 75);
    const copies = 1 + Math.floor(random() * 5);
    const availableCopies = Math.floor(random() * (copies + 1));
    const isbnDigits = String(seed * 100000 + index).padStart(9, '0').slice(-9);
    const isbn = buildIsbn(`978${isbnDigits}`);

    books.push({
      id: index + 1,
      title,
      author: base.author,
      year,
      genre: base.genre,
      isbn,
      copies,
      availableCopies,
      available: availableCopies > 0,
      reviews: [],
      createdAt,
    });
  }

  return books;
}

const { number: groupNumber, year: groupYear } = parseGroup(config.baseGroup);
const generationSeed = groupNumber * 100 + groupYear;

let books = generateBooks(config.bookCount, generationSeed);
let nextId = books.length + 1;
let nextReviewId = 1;

// Добавим несколько отзывов, чтобы GET /api/books/:id сразу возвращал данные.
books.forEach((book, index) => {
  if (index > 0 && index % 7 === 0) {
    book.reviews.push({
      id: nextReviewId,
      user: 'Читатель Библиотекин',
      rating: (index % 5) + 1,
      comment: 'Интересная книга, рекомендую к прочтению.',
      date: '2024-02-01T10:00:00.000Z',
    });
    nextReviewId += 1;
  }
});

/**
 * Глубокая копия книги.
 * @param {Object} book
 * @returns {Object}
 */
function cloneBook(book) {
  return {
    ...book,
    reviews: book.reviews.map((review) => ({ ...review })),
  };
}

/**
 * Возвращает все книги.
 * @returns {Array<Object>}
 */
function list() {
  return books.map(cloneBook);
}

/**
 * Находит книгу по ID.
 * @param {number} id
 * @returns {Object|null}
 */
function find(id) {
  const book = books.find((item) => item.id === id);
  return book ? cloneBook(book) : null;
}

/**
 * Проверяет наличие дубликата по названию и автору.
 * @param {string} title
 * @param {string} author
 * @param {number} [excludeId]
 * @returns {Object|undefined}
 */
function findDuplicate(title, author, excludeId) {
  const normalizedTitle = String(title).trim().toLowerCase();
  const normalizedAuthor = String(author).trim().toLowerCase();

  return books.find(
    (book) =>
      book.id !== excludeId &&
      book.title.toLowerCase() === normalizedTitle &&
      book.author.toLowerCase() === normalizedAuthor
  );
}

/**
 * Создаёт книгу.
 * @param {Object} data
 * @returns {Object}
 */
function create(data) {
  const duplicate = findDuplicate(data.title, data.author);

  if (duplicate) {
    throw new HttpError(
      409,
      `Книга "${data.title}" автора ${data.author} уже есть в библиотеке`,
      { existingId: duplicate.id }
    );
  }

  const copies = data.copies ?? 1;
  const availableCopies = data.availableCopies ?? copies;
  const isbn = data.isbn || buildIsbn(
    `978${String(generationSeed * 100000 + nextId).padStart(9, '0').slice(-9)}`
  );

  const book = {
    id: nextId,
    title: data.title,
    author: data.author,
    year: data.year,
    genre: data.genre || 'не указан',
    isbn,
    copies,
    availableCopies,
    available: availableCopies > 0,
    reviews: [],
    createdAt: new Date().toISOString(),
  };

  nextId += 1;
  books.push(book);

  return cloneBook(book);
}

/**
 * Обновляет книгу.
 * @param {number} id
 * @param {Object} changes
 * @returns {Object|null}
 */
function update(id, changes) {
  const index = books.findIndex((item) => item.id === id);

  if (index === -1) {
    return null;
  }

  const current = books[index];

  if (changes.title !== undefined || changes.author !== undefined) {
    const duplicate = findDuplicate(
      changes.title ?? current.title,
      changes.author ?? current.author,
      id
    );

    if (duplicate) {
      throw new HttpError(
        409,
        'Книга с таким названием и автором уже есть в библиотеке',
        { existingId: duplicate.id }
      );
    }
  }

  const updated = { ...current, ...changes };

  if (changes.copies !== undefined && changes.availableCopies === undefined) {
    updated.availableCopies = Math.min(current.availableCopies, updated.copies);
  }

  updated.available = updated.availableCopies > 0;
  books[index] = updated;

  return cloneBook(updated);
}

/**
 * Удаляет книгу.
 * @param {number} id
 * @returns {Object|null}
 */
function remove(id) {
  const index = books.findIndex((item) => item.id === id);

  if (index === -1) {
    return null;
  }

  const [removed] = books.splice(index, 1);
  return cloneBook(removed);
}

/**
 * Проверяет допустимое поле сортировки.
 * @param {string} sort
 * @returns {boolean}
 */
function isValidSort(sort) {
  if (!sort) {
    return true;
  }

  const field = sort.startsWith('-') ? sort.slice(1) : sort;
  return SORT_FIELDS.has(field);
}

/**
 * Применяет сортировку.
 * @param {Array<Object>} items
 * @param {string} sort
 * @returns {Array<Object>}
 */
function applySort(items, sort) {
  if (!sort) {
    return items;
  }

  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;
  const factor = descending ? -1 : 1;

  return [...items].sort((a, b) => {
    if (field === 'id' || field === 'year') {
      return (a[field] - b[field]) * factor;
    }

    return String(a[field]).localeCompare(String(b[field]), 'ru') * factor;
  });
}

/**
 * Фильтрация, поиск, сортировка и пагинация.
 * @param {Object} params
 * @returns {{total: number, page: number, limit: number, pages: number, books: Array<Object>}}
 */
function query(params) {
  const {
    author,
    year,
    yearFrom,
    yearTo,
    genre,
    search,
    sort,
    available,
    page = 1,
    limit = 10,
  } = params;

  let result = books.map(cloneBook);

  if (author) {
    const needle = String(author).trim().toLowerCase();
    result = result.filter((book) =>
      book.author.toLowerCase().includes(needle)
    );
  }

  if (year !== undefined) {
    result = result.filter((book) => book.year === Number(year));
  }

  if (yearFrom !== undefined) {
    result = result.filter((book) => book.year >= Number(yearFrom));
  }

  if (yearTo !== undefined) {
    result = result.filter((book) => book.year <= Number(yearTo));
  }

  if (genre) {
    const needle = String(genre).trim().toLowerCase();
    result = result.filter((book) => book.genre.toLowerCase() === needle);
  }

  if (available !== undefined) {
    result = result.filter((book) => book.available === available);
  }

  if (search) {
    const needle = String(search).trim().toLowerCase();
    result = result.filter(
      (book) =>
        book.title.toLowerCase().includes(needle) ||
        book.author.toLowerCase().includes(needle)
    );
  }

  result = applySort(result, sort);

  const total = result.length;
  const pageNumber = Math.max(1, Number(page) || 1);
  const pageSize = Math.max(1, Number(limit) || 10);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = (pageNumber - 1) * pageSize;

  return {
    total,
    page: pageNumber,
    limit: pageSize,
    pages,
    books: result.slice(start, start + pageSize),
  };
}

/**
 * Статистика по библиотеке.
 * @returns {Object}
 */
function stats() {
  const byAuthor = {};
  const byGenre = {};
  let oldestYear = null;
  let newestYear = null;
  let available = 0;

  for (const book of books) {
    byAuthor[book.author] = (byAuthor[book.author] || 0) + 1;
    byGenre[book.genre] = (byGenre[book.genre] || 0) + 1;

    oldestYear = oldestYear === null ? book.year : Math.min(oldestYear, book.year);
    newestYear = newestYear === null ? book.year : Math.max(newestYear, book.year);

    if (book.available) {
      available += 1;
    }
  }

  return {
    total: books.length,
    available,
    unavailable: books.length - available,
    byAuthor,
    byGenre,
    oldestYear,
    newestYear,
  };
}

/**
 * Возвращает только доступные книги.
 * @returns {Array<Object>}
 */
function listAvailable() {
  return books.filter((book) => book.available).map(cloneBook);
}

/**
 * Рекомендации на основе жанра.
 * @param {{genre?: string, limit?: number}} [options]
 * @returns {{genre: string, books: Array<Object>}}
 */
function recommendations({ genre, limit = 5 } = {}) {
  let targetGenre = genre;

  if (!targetGenre) {
    const byGenre = stats().byGenre;
    targetGenre = Object.keys(byGenre).sort(
      (a, b) => byGenre[b] - byGenre[a]
    )[0];
  }

  const needle = String(targetGenre).toLowerCase();
  const result = books
    .filter(
      (book) => book.available && book.genre.toLowerCase() === needle
    )
    .sort((a, b) => b.year - a.year)
    .slice(0, Math.max(1, Number(limit) || 5))
    .map(cloneBook);

  return { genre: targetGenre, books: result };
}

/**
 * Добавляет отзыв к книге.
 * @param {number} id
 * @param {{user: string, rating: number, comment?: string}} data
 * @returns {Object|null}
 */
function addReview(id, data) {
  const book = books.find((item) => item.id === id);

  if (!book) {
    return null;
  }

  const review = {
    id: nextReviewId,
    user: data.user,
    rating: data.rating,
    comment: data.comment || '',
    date: new Date().toISOString(),
  };

  nextReviewId += 1;
  book.reviews.push(review);

  return { ...review };
}

/**
 * Импортирует книги из массива записей.
 * @param {Array<Object>} records
 * @returns {{imported: number, skipped: number, errors: string[]}}
 */
function importBooks(records) {
  const errors = [];
  let imported = 0;
  let skipped = 0;

  records.forEach((record, index) => {
    const title = String(record.title || '').trim();
    const author = String(record.author || '').trim();
    const year = Number(record.year);
    const genre = String(record.genre || 'не указан').trim();
    const copies = record.copies === undefined ? 1 : Number(record.copies);

    if (title === '' || author === '') {
      errors.push(`Строка ${index + 1}: не указаны название или автор`);
      skipped += 1;
      return;
    }

    if (!Number.isInteger(year) || year < 1000 || year > new Date().getFullYear()) {
      errors.push(`Строка ${index + 1}: некорректный год издания "${record.year}"`);
      skipped += 1;
      return;
    }

    if (!Number.isInteger(copies) || copies < 1 || copies > 100) {
      errors.push(`Строка ${index + 1}: некорректное количество экземпляров`);
      skipped += 1;
      return;
    }

    if (findDuplicate(title, author)) {
      skipped += 1;
      return;
    }

    const isbn = record.isbn && isValidIsbn(String(record.isbn).trim())
      ? String(record.isbn).trim()
      : buildIsbn(
        `978${String(generationSeed * 100000 + nextId).padStart(9, '0').slice(-9)}`
      );

    books.push({
      id: nextId,
      title,
      author,
      year,
      genre,
      isbn,
      copies,
      availableCopies: copies,
      available: true,
      reviews: [],
      createdAt: new Date().toISOString(),
    });

    nextId += 1;
    imported += 1;
  });

  return { imported, skipped, errors };
}

/**
 * Возвращает данные для сброса в тестах (не используется в API).
 * @returns {{count: number, seed: number}}
 */
function getGenerationInfo() {
  return { count: books.length, seed: generationSeed };
}

module.exports = {
  list,
  find,
  create,
  update,
  remove,
  query,
  stats,
  listAvailable,
  recommendations,
  addReview,
  importBooks,
  isValidSort,
  isValidIsbn,
  buildIsbn,
  getGenerationInfo,
  parseGroup,
};
