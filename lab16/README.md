# Лабораторная работа №16 — Express.js

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Учебная группа:** ББМО-01-23
**Вариант:** 18

REST API библиотеки на Express.js: HTML-страницы, CRUD книг, фильтрация,
пагинация, сортировка, middleware (логирование, сжатие, rate limiting,
обработка ошибок), JWT-аутентификация, роли, импорт/экспорт CSV,
кэширование и документация Swagger.

## Запуск

```bash
npm install
npm run lab16:start      # http://localhost:3000
npm run lab16:test       # 48 автотестов
```

## Демо-учётные записи

| Роль | Email | Пароль |
|---|---|---|
| Администратор | `admin@library.local` | `admin123` |
| Читатель | `reader@library.local` | `reader123` |

Токен выдаётся в `POST /auth/login` и передаётся в заголовке:

```http
Authorization: Bearer <token>
```

## Соответствие заданиям

| Задание | Что реализовано |
|---|---|
| 1. Базовый сервер | `GET /`, `GET /about`, `GET /contacts`, запуск на порту 3000 |
| 2. HTTP-методы и маршруты | `GET/POST/PUT/DELETE /api/books`, `GET /api/books/:id`, `GET /api/books/search?author=` |
| 3. Middleware | Логирование, `compression` (gzip/deflate), rate limiter (100 req/min, 429), обработчик ошибок, `/error`, `/async-error` |
| 4. URL и query-параметры | Фильтры `author`, `year`, `yearFrom`, `yearTo`, `genre`, `search`; пагинация `limit`/`page`; сортировка `sort`; статистика; валидация; журнал операций |
| 5. Экспертный уровень | 100 сгенерированных книг, ISBN-13, JWT, роли, отзывы, экспорт/импорт CSV, рекомендации, доступные книги, Swagger, Joi, кэш на 5 минут |

## Основные маршруты

### Страницы

- `GET /` — HTML-страница с информацией о ЛР, группе, дате и маршрутах.
- `GET /about` — информация о разработчике.
- `GET /contacts` — контакты.
- `GET /error`, `GET /async-error` — проверка обработчика ошибок.

### Книги

- `GET /api/books` — без query-параметров возвращает массив всех книг.
- `GET /api/books?author=Толстой&yearFrom=1800&yearTo=1900&sort=-year&limit=10&page=2`
  — объект `{ total, page, limit, pages, filters, books }`.
- `GET /api/books/:id` — книга с отзывами.
- `GET /api/books/search?author=Толстой` — поиск по автору, названию или жанру.
- `GET /api/books/stats` — количество книг, по авторам и жанрам, самый старый и новый год.
- `GET /api/books/available` — доступные книги.
- `GET /api/books/recommendations?genre=фантастика` — рекомендации по жанру.
- `GET /api/books/export?format=csv|json` — экспорт.
- `POST /api/books/import` — импорт CSV (администратор).
- `POST /api/books` — создание (администратор).
- `PUT /api/books/:id` — обновление (любой авторизованный пользователь).
- `DELETE /api/books/:id` — удаление (администратор).
- `POST /api/books/:id/reviews` — добавить отзыв (любой авторизованный пользователь).

### Аутентификация

- `POST /auth/register` — `{ email, password, name }`.
- `POST /auth/login` — `{ email, password }` → JWT.
- `GET /auth/me` — текущий пользователь.

### Администрирование

- `GET /api/admin/stats` — статистика библиотеки и пользователей.
- `GET /api/admin/users` — список пользователей.
- `DELETE /api/admin/users/:id` — удаление пользователя.

### Документация

- `GET /api-docs` — Swagger UI.
- `GET /api-docs.json` — OpenAPI 3.0.

## Аутентификация и совместимость заданий

Задания 2–4 предполагают запросы к `/api/books` без токена, а задание 5
требует защиты маршрутов JWT. Поэтому по умолчанию:

- чтение (`GET`) открыто — задания 2–4 проверяются без токена;
- изменение (`POST`, `PUT`, `DELETE`) требует JWT;
- создание и удаление книг доступно только роли `admin`.

Чтобы включить полную защиту всех маршрутов `/api/books` (как в задании 5):

```bash
STRICT_AUTH=true npm run lab16:start
```

## Примеры

```bash
# Логин администратора
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@library.local","password":"admin123"}'

# Список книг с фильтрами
curl "http://localhost:3000/api/books?author=Толстой&sort=-year&limit=5"

# Создание книги
curl -X POST http://localhost:3000/api/books \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"title":"Мастер и Маргарита","author":"Михаил Булгаков","year":1967,"genre":"роман"}'

# Импорт CSV
curl -X POST http://localhost:3000/api/books/import \
  -H "Content-Type: text/csv" \
  -H "Authorization: Bearer <token>" \
  --data-binary $'title,author,year,genre,copies\nНовая книга,Автор,2001,роман,2'
```

## Скриншоты

Выполнение запросов в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод сервера.

| Файл | Что показывает |
|---|---|
| `screenshots/01-server-start.png` | Запуск сервера: студент, группа, 100 сгенерированных книг, адрес Swagger UI |
| `screenshots/02-home-page.png` | `GET /` — HTML-страница: статус, `Content-Type`, размер, поля страницы |
| `screenshots/03-books-list.png` | `GET /api/books` — массив из 100 книг |
| `screenshots/04-books-filters.png` | Фильтр по жанру, сортировка `-year`, пагинация `limit=5` |
| `screenshots/05-book-by-id.png` | `GET /api/books/:id` — книга с отзывами |
| `screenshots/06-auth.png` | `POST /auth/login`, JWT-токен и `GET /auth/me` |
| `screenshots/07-crud.png` | Создание, обновление и удаление книги администратором |
| `screenshots/08-compression-cache.png` | Сжатие (`Content-Encoding: gzip`) и кэш (`X-Cache: MISS → HIT`) |
| `screenshots/09-rate-limit.png` | Rate limiter: 99 ответов `200`, 6 ответов `429` |
| `screenshots/10-errors.png` | Обработка ошибок: 500 для `/error` и `/async-error`, 400 при неверном `sort` |
| `screenshots/11-csv.png` | Экспорт книг в CSV и импорт новой книги |
| `screenshots/12-swagger.png` | OpenAPI 3.0.3: 12 маршрутов и Swagger UI |
| `screenshots/13-tests.png` | Автотесты: «Пройдено: 48, провалено: 0» |


Все скриншоты получены в реальной консоли PowerShell на Windows 11 и встроены в отчёт.

#### 01. Запуск сервера: студент, группа, 100 сгенерированных книг, адрес Swagger UI

![Запуск сервера: студент, группа, 100 сгенерированных книг, адрес Swagger UI](screenshots/01-server-start.png)

#### 02. `GET /` — HTML-страница: статус, `Content-Type`, размер, поля страницы

![`GET /` — HTML-страница: статус, `Content-Type`, размер, поля страницы](screenshots/02-home-page.png)

#### 03. `GET /api/books` — массив из 100 книг

![`GET /api/books` — массив из 100 книг](screenshots/03-books-list.png)

#### 04. Фильтр по жанру, сортировка `-year`, пагинация `limit=5`

![Фильтр по жанру, сортировка `-year`, пагинация `limit=5`](screenshots/04-books-filters.png)

#### 05. `GET /api/books/:id` — книга с отзывами

![`GET /api/books/:id` — книга с отзывами](screenshots/05-book-by-id.png)

#### 06. `POST /auth/login`, JWT-токен и `GET /auth/me`

![`POST /auth/login`, JWT-токен и `GET /auth/me`](screenshots/06-auth.png)

#### 07. Создание, обновление и удаление книги администратором

![Создание, обновление и удаление книги администратором](screenshots/07-crud.png)

#### 08. Сжатие (`Content-Encoding: gzip`) и кэш (`X-Cache: MISS → HIT`)

![Сжатие (`Content-Encoding: gzip`) и кэш (`X-Cache: MISS → HIT`)](screenshots/08-compression-cache.png)

#### 09. Rate limiter: 99 ответов `200`, 6 ответов `429`

![Rate limiter: 99 ответов `200`, 6 ответов `429`](screenshots/09-rate-limit.png)

#### 10. Обработка ошибок: 500 для `/error` и `/async-error`, 400 при неверном `sort`

![Обработка ошибок: 500 для `/error` и `/async-error`, 400 при неверном `sort`](screenshots/10-errors.png)

#### 11. Экспорт книг в CSV и импорт новой книги

![Экспорт книг в CSV и импорт новой книги](screenshots/11-csv.png)

#### 12. OpenAPI 3.0.3: 12 маршрутов и Swagger UI

![OpenAPI 3.0.3: 12 маршрутов и Swagger UI](screenshots/12-swagger.png)

#### 13. Автотесты: «Пройдено: 48, провалено: 0»

![Автотесты: «Пройдено: 48, провалено: 0»](screenshots/13-tests.png)

<!-- screenshots-gallery -->

## Структура

```text
lab16/
├── server.js                 # запуск сервера
├── app.js                    # сборка Express-приложения
├── config.js                 # конфигурация и демо-пользователи
├── swagger.js                # OpenAPI-спецификация
├── middleware/
│   ├── logger.js             # логирование запросов
│   ├── error-handler.js      # централизованная обработка ошибок
│   ├── rate-limiter.js       # 100 запросов в минуту
│   ├── cache.js              # in-memory кэш на 5 минут
│   └── auth.js               # JWT и проверка ролей
├── routes/
│   ├── pages.js              # /, /about, /contacts, /error, /async-error
│   ├── books.js              # /api/books
│   ├── auth.js               # /auth
│   └── admin.js              # /api/admin
├── data/
│   ├── books.js              # генерация 100 книг и операции
│   └── users.js              # пользователи и bcrypt
├── utils/
│   ├── http-error.js
│   ├── validate.js           # Joi-схемы
│   ├── csv.js
│   ├── format.js
│   ├── async-handler.js
│   └── operation-log.js      # журнал операций
└── test-api.js               # 48 автотестов
```

Журнал операций пишется в `lab16/logs/operations.log` и не попадает в Git.
