/**
 * OpenAPI-спецификация для Swagger UI (задание 5).
 * Доступна по адресу /api-docs, JSON — /api-docs.json.
 */

const config = require('./config');

const bookSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer', example: 1 },
    title: { type: 'string', example: 'Война и мир' },
    author: { type: 'string', example: 'Лев Толстой' },
    year: { type: 'integer', example: 1869 },
    genre: { type: 'string', example: 'роман' },
    isbn: { type: 'string', example: '9781230000012' },
    copies: { type: 'integer', example: 3 },
    availableCopies: { type: 'integer', example: 2 },
    available: { type: 'boolean', example: true },
    reviews: {
      type: 'array',
      items: { $ref: '#/components/schemas/Review' },
    },
    createdAt: { type: 'string', format: 'date-time' },
  },
};

const reviewSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer', example: 1 },
    user: { type: 'string', example: 'Читатель Библиотекин' },
    rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
    comment: { type: 'string', example: 'Отличная книга' },
    date: { type: 'string', format: 'date-time' },
  },
};

const errorSchema = {
  type: 'object',
  properties: {
    error: { type: 'string', example: 'Книга не найдена' },
    status: { type: 'integer', example: 404 },
    details: {
      type: 'array',
      items: { type: 'string' },
    },
  },
};

const userSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer', example: 1 },
    email: { type: 'string', example: 'reader@library.local' },
    name: { type: 'string', example: 'Читатель Библиотекин' },
    role: { type: 'string', enum: ['admin', 'reader'] },
    createdAt: { type: 'string', format: 'date-time' },
  },
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'Библиотека — API лабораторной работы №16',
    version: '1.0.0',
    description:
      'REST API библиотеки на Express.js: CRUD, фильтрация, пагинация, ' +
      'сортировка, JWT-аутентификация, роли, экспорт/импорт CSV, кэширование.',
  },
  servers: [
    {
      url: `http://localhost:${config.port}`,
      description: 'Локальный сервер',
    },
  ],
  tags: [
    { name: 'Books', description: 'Операции с книгами' },
    { name: 'Auth', description: 'Регистрация и вход' },
    { name: 'Admin', description: 'Административные операции' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      Book: bookSchema,
      Review: reviewSchema,
      Error: errorSchema,
      User: userSchema,
    },
  },
  paths: {
    '/api/books': {
      get: {
        tags: ['Books'],
        summary: 'Список книг с фильтрацией, сортировкой и пагинацией',
        parameters: [
          { name: 'author', in: 'query', schema: { type: 'string' } },
          { name: 'year', in: 'query', schema: { type: 'integer' } },
          { name: 'yearFrom', in: 'query', schema: { type: 'integer' } },
          { name: 'yearTo', in: 'query', schema: { type: 'integer' } },
          { name: 'genre', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'available', in: 'query', schema: { type: 'boolean' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        ],
        responses: {
          200: {
            description: 'Массив книг или объект с пагинацией',
            content: {
              'application/json': {
                schema: {
                  oneOf: [
                    { type: 'array', items: bookSchema },
                    {
                      type: 'object',
                      properties: {
                        total: { type: 'integer' },
                        page: { type: 'integer' },
                        limit: { type: 'integer' },
                        pages: { type: 'integer' },
                        books: { type: 'array', items: bookSchema },
                      },
                    },
                  ],
                },
              },
            },
          },
          400: {
            description: 'Ошибка валидации',
            content: { 'application/json': { schema: errorSchema } },
          },
        },
      },
      post: {
        tags: ['Books'],
        summary: 'Создание книги (только администратор)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title', 'author', 'year'],
                properties: {
                  title: { type: 'string', example: 'Мастер и Маргарита' },
                  author: { type: 'string', example: 'Михаил Булгаков' },
                  year: { type: 'integer', example: 1967 },
                  genre: { type: 'string', example: 'роман' },
                  isbn: { type: 'string', example: '9785000000000' },
                  copies: { type: 'integer', example: 3 },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Созданная книга',
            content: { 'application/json': { schema: bookSchema } },
          },
          400: { description: 'Ошибка валидации' },
          401: { description: 'Требуется JWT' },
          403: { description: 'Нужна роль администратора' },
          409: { description: 'Дубликат книги' },
        },
      },
    },
    '/api/books/{id}': {
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'integer' },
        },
      ],
      get: {
        tags: ['Books'],
        summary: 'Книга по ID с отзывами',
        responses: {
          200: {
            description: 'Книга',
            content: { 'application/json': { schema: bookSchema } },
          },
          404: { description: 'Книга не найдена' },
        },
      },
      put: {
        tags: ['Books'],
        summary: 'Обновление книги (требуется JWT)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  author: { type: 'string' },
                  year: { type: 'integer' },
                  genre: { type: 'string' },
                  copies: { type: 'integer' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Обновлённая книга' },
          400: { description: 'Ошибка валидации' },
          401: { description: 'Требуется JWT' },
          404: { description: 'Книга не найдена' },
        },
      },
      delete: {
        tags: ['Books'],
        summary: 'Удаление книги (только администратор)',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Книга удалена' },
          401: { description: 'Требуется JWT' },
          403: { description: 'Нужна роль администратора' },
          404: { description: 'Книга не найдена' },
        },
      },
    },
    '/api/books/search': {
      get: {
        tags: ['Books'],
        summary: 'Поиск книг по автору, названию или жанру',
        parameters: [
          { name: 'author', in: 'query', schema: { type: 'string' } },
          { name: 'title', in: 'query', schema: { type: 'string' } },
          { name: 'genre', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'Найденные книги',
            content: {
              'application/json': {
                schema: { type: 'array', items: bookSchema },
              },
            },
          },
        },
      },
    },
    '/api/books/stats': {
      get: {
        tags: ['Books'],
        summary: 'Статистика библиотеки',
        responses: { 200: { description: 'Статистика' } },
      },
    },
    '/api/books/available': {
      get: {
        tags: ['Books'],
        summary: 'Доступные книги',
        responses: {
          200: {
            description: 'Список доступных книг',
            content: {
              'application/json': {
                schema: { type: 'array', items: bookSchema },
              },
            },
          },
        },
      },
    },
    '/api/books/recommendations': {
      get: {
        tags: ['Books'],
        summary: 'Рекомендации по жанру',
        parameters: [
          { name: 'genre', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 5 } },
        ],
        responses: { 200: { description: 'Рекомендованные книги' } },
      },
    },
    '/api/books/export': {
      get: {
        tags: ['Books'],
        summary: 'Экспорт книг в CSV или JSON',
        parameters: [
          {
            name: 'format',
            in: 'query',
            schema: { type: 'string', enum: ['csv', 'json'], default: 'json' },
          },
        ],
        responses: { 200: { description: 'Файл с книгами' } },
      },
    },
    '/api/books/import': {
      post: {
        tags: ['Books'],
        summary: 'Импорт книг из CSV (только администратор)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'text/csv': {
              schema: { type: 'string' },
              example:
                'title,author,year,genre,isbn,copies\nНовая книга,Автор,2001,роман,,2',
            },
            'application/json': {
              schema: {
                type: 'object',
                properties: { csv: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          201: { description: 'Импорт выполнен' },
          401: { description: 'Требуется JWT' },
          403: { description: 'Нужна роль администратора' },
        },
      },
    },
    '/api/books/{id}/reviews': {
      post: {
        tags: ['Books'],
        summary: 'Добавление отзыва к книге',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['rating'],
                properties: {
                  rating: { type: 'integer', minimum: 1, maximum: 5 },
                  comment: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Созданный отзыв',
            content: { 'application/json': { schema: reviewSchema } },
          },
          401: { description: 'Требуется JWT' },
          404: { description: 'Книга не найдена' },
        },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Регистрация читателя',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password', 'name'],
                properties: {
                  email: { type: 'string', example: 'user@example.com' },
                  password: { type: 'string', example: 'secret123' },
                  name: { type: 'string', example: 'Иван Читатель' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Пользователь зарегистрирован' },
          400: { description: 'Ошибка валидации' },
          409: { description: 'Email уже занят' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Вход и получение JWT',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'admin@library.local' },
                  password: { type: 'string', example: 'admin123' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'JWT-токен' },
          401: { description: 'Неверный email или пароль' },
        },
      },
    },
    '/api/admin/users': {
      get: {
        tags: ['Admin'],
        summary: 'Список пользователей (только администратор)',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Пользователи',
            content: {
              'application/json': {
                schema: { type: 'array', items: userSchema },
              },
            },
          },
          403: { description: 'Нужна роль администратора' },
        },
      },
    },
  },
};
