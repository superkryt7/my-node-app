# Лабораторная работа №24. REST API для работы с пользователями на MongoDB и Koa.js

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Вариант:** 18

## Цель работы

Сформировать умение анализировать методы создания REST API для работы с
пользователями при помощи MongoDB и Koa.js: подключение к MongoDB, слоистая
архитектура (routes → controllers → services → models), валидация данных,
пагинация, фильтрация, сортировка, текстовый поиск, агрегации и экспорт,
аутентификация через JWT, авторизация по ролям, хэширование паролей,
rate limiting, журналирование, документация OpenAPI/Swagger, мониторинг,
WebSocket-уведомления, контейнеризация и CI/CD.

## Технологии и окружение

- Node.js `v26.14.0`, npm `11.21.3` (в CI и Docker-образе — Node.js `22`);
- MongoDB `7.0.14` — локальный реплика-сет `rs0` из одного узла;
- `koa` `3.3.0`, `@koa/router` `15.7.1`, `koa-bodyparser` `4.4.1`,
  `@koa/multer` `4.0.0`;
- `mongodb` `7.10.1` — официальный драйвер MongoDB;
- `joi` `18.3.2` — валидация тела запроса и query-параметров;
- `jsonwebtoken` `9.0.3` — JWT (HS256), `bcryptjs` `3.0.3` — хэширование паролей;
- `helmet` `9.0.0` — security-заголовки, CORS — собственный middleware;
- `winston` `3.19.0` — журналы (JSON-файлы и текстовый журнал сервера);
- `prom-client` `15.1.3` — метрики Prometheus;
- `swagger-jsdoc` `6.3.0` + `swagger-ui-dist` `5.36.0` — OpenAPI-спецификация
  и Swagger UI;
- `nodemailer` `10.6.7` — уведомления на email (по умолчанию `jsonTransport`);
- `ws` `8.23.3` — WebSocket-сервер и демонстрационный клиент;
- `jest` `30.5.2`, `supertest` `7.3.2`, `mongodb-memory-server` `12.0.0` — тесты;
- `eslint` `10.17.0` — линтер (flat config).

Параметры подключения и секреты хранятся в файле `.env` в корне проекта
(не попадает в репозиторий). Шаблон — `.env.example`.

### Переменные окружения

| Переменная | Значение по умолчанию | Назначение |
|---|---|---|
| `MONGO_HOST`, `MONGO_PORT` | `localhost`, `27017` | адрес MongoDB |
| `MONGO_USER`, `MONGO_PASSWORD` | `student`, `student478pass` | учётная запись MongoDB |
| `MONGO_REPLICA_SET` | `rs0` | реплика-сет (нужен для Change Stream) |
| `LAB24_MONGO_DB` | `lab24_478` | БД основного API (задания 2–5) |
| `LAB24_MONGO_AUTH_SOURCE` | `lab23_478` | БД аутентификации пользователя MongoDB |
| `LAB24_TASK1_DB` | `lab24_478_task1` | отдельная БД задания 1 |
| `PORT`, `WS_PORT` | `3000`, `3001` | HTTP-сервер и WebSocket-сервер |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | — | секреты подписи токенов |
| `JWT_ACCESS_TTL_SECONDS` | `900` | срок жизни access-токена (15 минут) |
| `JWT_REFRESH_TTL_SECONDS` | `604800` | срок жизни refresh-токена (7 дней) |
| `BCRYPT_ROUNDS` | `10` | число раундов bcrypt |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | `60000`, `100` | rate limiting: 100 запросов в минуту на IP |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:3001,http://localhost:5173` | разрешённые Origin |
| `LAB24_UPLOADS_DIR` | `./lab24/uploads` | каталог аватаров |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | — | SMTP; без `SMTP_HOST` письма имитируются (`jsonTransport`) |
| `HTTPS_KEY_PATH`, `HTTPS_CERT_PATH` | — | сертификаты для HTTPS (опционально) |
| `BODY_LIMIT` | `100kb` | лимит тела запроса |
| `STUDENT_GROUP` | `478` | группа в заголовке `X-Group` |

Пользователю MongoDB `student` выданы роли `readWrite` и `dbAdmin` на БД
`lab24_478` и `lab24_478_task1`, а также `clusterMonitor` на `admin`.

## Структура

```
lab24/
├── src/
│   ├── app.js                      # сборка Koa-приложения и middleware
│   ├── server.js                   # точка входа: MongoDB, миграции, WebSocket
│   ├── websocket.js                # WebSocket-сервер и Change Stream users
│   ├── config/index.js             # конфигурация, URI MongoDB, JWT, rate limit
│   ├── controllers/                # userController, authController, adminController,
│   │                               # monitoringController
│   ├── docs/swagger.js             # OpenAPI-описание (swagger-jsdoc)
│   ├── middleware/                 # auth, db, error, group, logger, metrics,
│   │                               # rateLimit, role, security, staticFiles,
│   │                               # upload, validation
│   ├── models/                     # user.js, login-attempt.js
│   ├── routes/                     # index.js, users.js, auth.js, admin.js, monitoring.js
│   ├── services/                   # userService, authService, tokenService,
│   │                               # notificationService
│   └── utils/                      # csv, errors, logger, serializers, validation
├── task1/                          # задание 1: app.js, db.js, models/, controllers/, routes/
├── migrations/                     # 001-create-indexes.js, runner.js
├── scripts/                        # seed.js, ws-demo.js, generate-openapi.js
├── docker/                         # Dockerfile, Dockerfile.dockerignore, docker-compose.yml
├── docs/openapi.json               # сгенерированная OpenAPI-спецификация
├── tests/                          # unit/, integration/, helpers/, globalSetup/Teardown
├── jest.config.js                  # Jest: порог покрытия 80 %
├── eslint.config.js                # ESLint 10 (flat config)
├── README.md
└── screenshots/                    # скриншоты выполнения работы
```

## Задание 1. Базовый REST API на Koa.js и MongoDB

Файлы задания: `lab24/task1/app.js` (точка входа), `db.js` (подключение к
MongoDB), `models/user.js` (модель и валидация), `controllers/users.js`,
`routes/users.js`.

### Подключение к MongoDB

`lab24/task1/db.js` создаёт `MongoClient` один раз при старте, выполняет
`ping` и возвращает `{ client, db, config }`. Задание 1 использует отдельную
БД `LAB24_TASK1_DB` (по умолчанию `lab24_478_task1`), чтобы базовый CRUD не
пересекался с основной БД API `lab24_478`.

`app.js` передаёт `db` в middleware и в `ctx.db`, поэтому контроллеры не
создают соединений. При старте модель `User` получает коллекцию `users` и
создаёт индексы: уникальный `email_1` и `created_at_-1`.

### Модель и валидация

`lab24/task1/models/user.js` проверяет поля:

| Поле | Правила |
|---|---|
| `name` | обязательное, строка 2–100 символов |
| `email` | обязательное, формат e-mail, приводится к нижнему регистру, уникальное |
| `group_name` | обязательное, `^[0-9]{3}$`, справочник `478`–`482` |
| `age` | необязательное, целое 16–100 |
| `course` | необязательное, целое 1–4 |

Ошибки: `ValidationError` → HTTP 400 `{"error":"Validation failed","details":[...]}`,
`ConflictError` → HTTP 409 `Email already exists`, `NotFoundError` → HTTP 404.
`PUT` выполняет частичное обновление, `DELETE` — физическое удаление
(`findOneAndDelete`). Все ответы содержат заголовок `X-Group: 478`.

### Маршруты

| Метод | Путь | Назначение |
|---|---|---|
| `GET` | `/api/users` | список пользователей |
| `GET` | `/api/users/:id` | пользователь по `ObjectId` |
| `POST` | `/api/users` | создание (HTTP 201) |
| `PUT` | `/api/users/:id` | частичное обновление |
| `DELETE` | `/api/users/:id` | удаление |

Пример:

```bash
curl -X POST http://localhost:3000/api/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Иван Иванов","email":"ivan.ivanov@student.example","group_name":"478","age":20,"course":2}'
```

```json
{
  "data": {
    "_id": "6b2459...",
    "name": "Иван Иванов",
    "email": "ivan.ivanov@student.example",
    "group_name": "478",
    "age": 20,
    "course": 2,
    "created_at": "2026-12-17T21:50:43.784Z",
    "updated_at": "2026-12-17T21:50:43.784Z"
  }
}
```

## Задание 2. MVC-архитектура, сервисы и middleware

### Модели

`lab24/src/models/user.js` — модель `User` со статическими методами:
`setCollection`, `ensureIndexes`, `findAll`, `count`, `findById`,
`findByEmail`, `create`, `update`, `delete` (soft delete), `hardDelete`,
`clear`, `search` (`$text`), `getStats` (агрегации), `addRefreshToken`,
`hasRefreshToken`, `removeRefreshToken`, `removeAllRefreshTokens`,
`updateRole`. Публичное представление пользователя (`toPublicUser`) не
содержит `passwordHash`, `refreshTokens`, `deleted_at` и `deleted_by`.

`lab24/src/models/login-attempt.js` — журнал попыток входа: `record`,
`listRecent`, `clear`, `ensureIndexes`.

### Сервисы

`lab24/src/services/userService.js` — бизнес-логика: `createUser`,
`listUsers`, `getUserById`, `updateUser`, `deleteUser`, `searchUsers`,
`getStats`, `exportUsers`, `importUsers`, `setAvatar`, `listAllForAdmin`.
Сервис проверяет уникальность email, хэширует пароль через bcrypt,
публикует события `user.created` / `user.updated` / `user.deleted` и
отправляет письма через `notificationService`.

`lab24/src/services/authService.js` — регистрация, вход, обновление и отзыв
refresh-токена, запись попыток входа. `tokenService.js` выпускает пару
JWT-токенов (HS256) и проверяет их тип (`access` / `refresh`).
`notificationService.js` — `sendEmail` (nodemailer, `jsonTransport` по
умолчанию) и шина событий `notify` / `onNotification`.

### Контроллеры и маршруты

`userController` (`list`, `search`, `stats`, `exportCsv`, `importUsers`,
`getById`, `create`, `update`, `remove`, `uploadAvatar`), `authController`
(`register`, `login`, `refresh`, `logout`), `adminController`
(`listUsers`, `listLoginAttempts`), `monitoringController` (`health`,
`ready`, `metrics`, `docsJson`, `docsUi`, `docsAsset`). Контроллеры не
работают с MongoDB напрямую — только через сервисы и модели.

### Middleware

| Middleware | Назначение |
|---|---|
| `group.js` | заголовок `X-Group: 478` во всех ответах |
| `error.js` | единая обработка ошибок: `ValidationError` → 400, `UnauthorizedError` → 401, `ForbiddenError` → 403, `NotFoundError` → 404, `ConflictError` → 409, прочее → 500 |
| `logger.js` | журнал HTTP-запросов (метод, путь, статус, длительность, IP) |
| `db.js` | передаёт подключение к MongoDB в `ctx.db` |
| `auth.js` | проверка `Authorization: Bearer <access-токен>` |
| `role.js` | `requireRole('admin')` и проверки владельца |
| `validation.js` | `validateBody` / `validateQuery` на основе Joi |
| `rateLimit.js` | 100 запросов в минуту на IP, заголовки `RateLimit-*` |
| `security.js` | `helmet` (CSP) и CORS по списку `CORS_ORIGINS` |
| `metrics.js` | счётчики и гистограммы Prometheus |
| `upload.js` | загрузка аватара (`multer`, memoryStorage, ≤ 2 МБ) |
| `staticFiles.js` | раздача `/uploads/*` с защитой от path traversal |

Валидация Joi (`lab24/src/utils/validation.js`) содержит схемы
`createUserSchema`, `updateUserSchema`, `registerSchema`, `loginSchema`,
`refreshSchema`, `listUsersQuerySchema`, `searchQuerySchema`,
`loginAttemptsQuerySchema`, `exportQuerySchema`, `importUsersSchema` и
сообщения на русском языке. Дополнительно `ensureValid` проверяет тело на
ключи, начинающиеся с `$`, и на точки в именах полей — защита от
NoSQL-инъекций.

### Миграции и seed

`lab24/migrations/001-create-indexes.js` создаёт индексы `users`
(`email_1` уникальный, `created_at_-1`, `name_text`, `group_name_1`,
`course_1`, `age_1`), `login_attempts.created_at_-1`; `runner.js` ведёт
коллекцию `migrations` и запускает неприменённые миграции при старте
сервера и командой `npm run lab24:migrate`.

```bash
npm run lab24:seed
```

```
[SEED] База данных: lab24_478
[SEED] Удалено старых пользователей: 100
[SEED] Пароли захешированы bcrypt (10 раундов)
[SEED] Добавлено пользователей: 100
[SEED] Группы: 478=40, 479=35, 480=25
[SEED] Курсы: 1=30, 2=35, 3=20, 4=15
[SEED] Демо-аккаунты:
[SEED]   admin@student.example / Admin478! — роль admin
[SEED]   moderator@student.example / Moder478! — роль moderator
[SEED]   ivan.ivanov@student.example / User478! — роль user
[SEED]   maria.petrova@student.example / User478! — роль user
```

## Задание 3. Пагинация, фильтрация, поиск, статистика и экспорт

### Параметры списка

| Параметр | Правила |
|---|---|
| `page` | целое ≥ 1, по умолчанию 1 |
| `limit` | целое 1–100, по умолчанию 10 |
| `group_name` | `478`–`482` |
| `course` | целое 1–4 |
| `age_min`, `age_max` | целые 16–100, `age_max ≥ age_min` |
| `search` | строка 2–100 (поиск по имени/email) |
| `sort` | `name`, `age`, `group_name`, `course`, `created_at`, `email` с префиксом `-` для убывания |

Ответ списка:

```json
{
  "data": [...],
  "pagination": {"total": 100, "page": 2, "limit": 3, "pages": 34}
}
```

### Эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| `GET` | `/api/users` | список с пагинацией, фильтрами и сортировкой |
| `GET` | `/api/users/search?q=...` | текстовый поиск с релевантностью (`score`) |
| `GET` | `/api/users/stats` | статистика: всего, средний возраст, по группам и курсам |
| `GET` | `/api/users/export?format=csv\|json` | экспорт всех пользователей |
| `GET` | `/api/users/:id` | пользователь по `ObjectId` |
| `POST` | `/api/users` | создание (JWT, HTTP 201) |
| `PUT` | `/api/users/:id` | обновление (JWT, admin или владелец) |
| `DELETE` | `/api/users/:id` | soft delete (JWT, admin или владелец) |
| `POST` | `/api/users/:id/avatar` | загрузка аватара (JWT, admin или владелец) |
| `POST` | `/api/users/import` | импорт JSON, 1–500 пользователей (JWT, admin) |

Примеры:

```bash
curl "http://localhost:3000/api/users?page=2&limit=3&sort=name"
curl "http://localhost:3000/api/users?group_name=478&course=2&age_min=18&age_max=22&limit=3&sort=-age"
curl "http://localhost:3000/api/users/search?q=%D0%98%D0%B2%D0%B0%D0%BD"
curl "http://localhost:3000/api/users/stats"
curl "http://localhost:3000/api/users/export?format=csv"
```

Статистика на seed-данных:

```json
{
  "total": 100,
  "averageAge": 23.08,
  "byGroup": {"478": 40, "479": 35, "480": 25},
  "byCourse": {"1": 30, "2": 35, "3": 20, "4": 15}
}
```

Неверные query-параметры возвращают HTTP 400 с массивом `details`
(например, `page=0`, `limit=101`, `sort=passwordHash`, `group_name=999`).

## Задание 4. Аутентификация, авторизация и безопасность

### Регистрация и вход

| Метод | Путь | Назначение |
|---|---|---|
| `POST` | `/api/auth/register` | регистрация, выдача пары токенов (HTTP 201) |
| `POST` | `/api/auth/login` | вход по email и паролю |
| `POST` | `/api/auth/refresh` | обновление пары токенов (ротация refresh) |
| `POST` | `/api/auth/logout` | отзыв refresh-токена |

Пароль хэшируется `bcryptjs` (10 раундов), в БД хранится только
`passwordHash`. Access-токен: HS256, 15 минут, claims `userId`, `email`,
`role`, `type: "access"`, `iat`, `exp`. Refresh-токен: HS256, 7 дней,
`type: "refresh"`, `jti`; выданные `jti` хранятся в `refreshTokens`
пользователя, при обновлении выполняется ротация (старый токен удаляется),
при `logout` — отзыв.

### Роли и защита маршрутов

- `user` — чтение, обновление и удаление своего профиля;
- `moderator` — чтение;
- `admin` — полный доступ, `GET /api/admin/users`,
  `GET /api/admin/login-attempts`, импорт пользователей.

Ошибки: 401 `Unauthorized` без токена и для refresh-токена в заголовке
`Authorization`; 401 `Token expired` (`code: TOKEN_EXPIRED`,
`action: refresh`) для истёкшего access-токена; 403
`Forbidden: admin role required` и
`Forbidden: admin or owner required` при недостатке прав.

### Rate limiting и журналирование

- 100 запросов в минуту на IP (окно 60 секунд), заголовки
  `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`; при
  превышении — HTTP 429 и `Retry-After`. Служебные пути `/health`,
  `/ready`, `/metrics`, `/api-docs*` исключены.
- Каждая попытка входа пишется в коллекцию `login_attempts` (`email`, `ip`,
  `user_agent`, `success`, `reason`, `created_at`) и в JSON-журнал
  `lab24/logs/auth.log`; журнал доступен администратору через
  `GET /api/admin/login-attempts`.
- Дополнительно: `helmet` (CSP), CORS по списку Origin, лимит тела
  запроса, защита от NoSQL-инъекций, опциональный HTTPS.

## Задание 5. Документация, мониторинг, WebSocket, Docker и CI/CD

### Swagger / OpenAPI

Аннотации `@openapi` находятся в контроллерах и `docs/swagger.js`.
`npm run lab24:swagger` генерирует `lab24/docs/openapi.json`:
OpenAPI `3.0.3`, 16 путей, 19 операций, схемы `User`, `Pagination`,
`Error`, `AuthTokens`, security scheme `bearerAuth`, теги `Users`, `Auth`,
`Admin`, `Monitoring`.

- `GET /api-docs` — Swagger UI;
- `GET /api-docs.json` — спецификация;
- `GET /api-docs/<asset>` — статические файлы `swagger-ui-dist`.

### Мониторинг и журналы

| Путь | Назначение |
|---|---|
| `GET /health` | статус, uptime, состояние БД, группа, имя БД |
| `GET /ready` | readiness-проверка (200/503) |
| `GET /metrics` | метрики Prometheus (`prom-client`) |

Метрики: `http_requests_total` (method/path/status),
`http_request_duration_seconds` (гистограмма), `process_*`, `nodejs_*`.
Журналы: `lab24/logs/app.log` и `lab24/logs/auth.log` — JSON-строки
(winston), `lab24/logs/server.log` — текстовый журнал сервера
(`[timestamp] [SERVICE|MODEL|WS|HTTP] сообщение {meta}`).

### Дополнительные возможности

- загрузка аватара `POST /api/users/:id/avatar` (multipart, JPEG/PNG/WebP,
  ≤ 2 МБ) и раздача `GET /uploads/avatars/<file>`;
- импорт `POST /api/users/import` (1–500 пользователей, отчёт
  `created`/`skipped` с причинами);
- экспорт CSV и JSON (`/api/users/export`);
- soft delete: `DELETE` выставляет `deleted_at` и `deleted_by`, документ
  остаётся в БД, API возвращает 404;
- WebSocket-уведомления `ws://localhost:3001`: Change Stream коллекции
  `users` транслирует события `user.created`, `user.updated`,
  `user.deleted` без секретных полей; демонстрация — `npm run lab24:ws-demo`;
- email-уведомления при регистрации и изменении профиля (nodemailer,
  `jsonTransport`, если SMTP не настроен).

### Docker

- `lab24/docker/Dockerfile` — multi-stage (`node:22-alpine`), установка
  production-зависимостей `npm ci --omit=dev`, non-root пользователь `app`,
  `HEALTHCHECK` на `/health`;
- `lab24/docker/Dockerfile.dockerignore` — в контекст сборки попадают только
  `package.json`, `package-lock.json` и каталоги `lab24/src`, `scripts`,
  `migrations`, `task1`, `docs`;
- `lab24/docker/docker-compose.yml` — сервисы `mongo` (`mongo:7.0` с
  `--replSet rs0`, порт `27018:27017`), `mongo-init` (инициализация
  реплика-сета и пользователя `student`) и `app` (порты 3000/3001,
  healthcheck, тома для БД и загрузок).

```bash
docker compose -f lab24/docker/docker-compose.yml up -d --build
docker compose -f lab24/docker/docker-compose.yml ps
docker compose -f lab24/docker/docker-compose.yml down -v
```

На локальной машине Docker CLI не установлен, поэтому запуск стека
выполняется в GitHub Actions (job `deploy-staging`); локально проверена
валидность compose-файла и его структура.

В GitHub Actions job `deploy-staging` выполнен успешно: `docker compose up -d
--no-build` поднял `mongo` (`healthy`), `mongo-init` (завершился с кодом 0) и
`app`; контейнер `lab24-app` ответил на `/health` (`200 OK`, `X-Group: 478`,
`group: "478"`, `database: "lab24_478"`), `/ready`, `/metrics`, seed создал
100 пользователей, `/api/users/stats` вернул `total: 100`, `/api-docs.json` —
OpenAPI `3.0.3`, затем стек остановлен (`down -v`).

### CI/CD

`.github/workflows/lab24-ci.yml` (workflow `Lab24 CI/CD`) запускается при
push в `feature/users-api` и `main`, при pull request в `main` и вручную
(`workflow_dispatch`), с фильтром по путям `lab24/**`, `package.json`,
`package-lock.json`, `.github/workflows/lab24-ci.yml`.

| Job | Что делает |
|---|---|
| `lint` | Node.js 22, `npm ci`, `npm run lab24:lint` |
| `test` | MongoDB 7.0 в реплика-сете `rs0` (docker), `npm run lab24:swagger`, `npm run lab24:test:coverage`, выгрузка покрытия артефактом |
| `docker` | сборка образа `lab24/docker/Dockerfile`, публикация в GHCR (`ghcr.io/<owner>/my-node-app-lab24:<sha>` и `:latest`), только не для PR |
| `deploy-staging` | `docker compose config`, `docker pull`, `docker compose up -d --no-build`, `ps`, smoke-тесты `/health`, `/ready`, `/metrics`, seed в контейнере, `/api/users/stats`, `/api-docs.json`, логи при ошибке, `down -v` |

Ветка `feature/users-api` успешно прошла workflow `Lab24 CI/CD` для push-запуска
[#50169433673](https://github.com/superkryt7/my-node-app/actions/runs/50169433673)
(коммит `65c530b`) и pull_request-запуска
[#50169444679](https://github.com/superkryt7/my-node-app/actions/runs/50169444679):
все 4 job'а (`lint`, `test`, `docker`, `deploy-staging`) завершились со
статусом `success` (см. скриншоты 59–61).

### Тестирование

```bash
npm run lab24:test
npm run lab24:test:coverage
npm run lab24:lint
```

- 7 сьютов, 93 теста (unit + integration + e2e), все проходят;
- покрытие: statements `94.1 %`, branches `81.88 %`, functions `91.63 %`,
  lines `95.1 %` (порог 80 %);
- ESLint: 65 файлов, 0 ошибок, 0 предупреждений.

## Скриншоты

Все скриншоты получены на локальном стенде: Node.js `v26.14.0`,
MongoDB `7.0.14` (`rs0`), БД `lab24_478` и `lab24_478_task1`.

#### 1. Структура проекта lab24

![Структура проекта lab24](screenshots/01-structure.png)

#### 2. Версии Node.js и npm

![Версии Node.js и npm](screenshots/02-versions.png)

#### 3. Шаблон `.env.example` с параметрами ЛР24

![Шаблон .env.example](screenshots/03-env.png)

#### 4. npm-скрипты ЛР24

![npm-скрипты ЛР24](screenshots/04-npm-scripts.png)

#### 5. Задание 1: структура `task1`

![Задание 1: структура task1](screenshots/05-task1-structure.png)

#### 6. Задание 1: запуск Koa-сервера и подключение к MongoDB

![Задание 1: запуск сервера](screenshots/06-task1-start.png)

#### 7. Задание 1: `POST /api/users`

![Задание 1: POST /api/users](screenshots/07-task1-create.png)

#### 8. Задание 1: `GET /api/users`

![Задание 1: GET /api/users](screenshots/08-task1-list.png)

#### 9. Задание 1: `PUT`, `DELETE` и 404 после удаления

![Задание 1: PUT, DELETE и 404](screenshots/09-task1-put-delete.png)

#### 10. Задание 1: ошибки валидации (400)

![Задание 1: ошибки валидации](screenshots/10-task1-validation.png)

#### 11. Задание 1: дубликат email (409)

![Задание 1: дубликат email](screenshots/11-task1-duplicate.png)

#### 12. Задание 1: 404 для несуществующего пользователя и маршрута

![Задание 1: 404](screenshots/12-task1-404.png)

#### 13. Задание 1: заголовок `X-Group: 478`

![Задание 1: заголовок X-Group](screenshots/13-task1-xgroup.png)

#### 14. Подготовка БД `lab24_478`: seed (100 пользователей)

![Seed БД lab24_478](screenshots/14-seed.png)

#### 15. Задание 2: структура MVC

![Задание 2: структура MVC](screenshots/15-task2-structure.png)

#### 16. Задание 2: работа модели `User`

![Задание 2: модель User](screenshots/16-task2-model.png)

#### 17. Задание 2: работа сервиса `userService`

![Задание 2: сервис userService](screenshots/17-task2-service.png)

#### 18. Задание 2: работа контроллера `userController`

![Задание 2: контроллер userController](screenshots/18-task2-controller.png)

#### 19. Задание 2: middleware `db.js` и `logger.js`

![Задание 2: middleware db и logger](screenshots/19-task2-middleware-db-logger.png)

#### 20. Задание 2: middleware `error.js`

![Задание 2: middleware error](screenshots/20-task2-middleware-error.png)

#### 21. Задание 2: middleware `validation.js`

![Задание 2: middleware validation](screenshots/21-task2-middleware-validation.png)

#### 22. Задание 2: цепочка middleware в действии

![Задание 2: цепочка middleware](screenshots/22-task2-middleware-chain.png)

#### 23. Задание 2: ошибка валидации Joi и защита от NoSQL-инъекции

![Задание 2: ошибка Joi](screenshots/23-task2-joi-error.png)

#### 24. Задание 2: проверка уникальности email (409)

![Задание 2: уникальность email](screenshots/24-task2-email-unique.png)

#### 25. Задание 3: пагинация

![Задание 3: пагинация](screenshots/25-task3-pagination.png)

#### 26. Задание 3: фильтрация

![Задание 3: фильтрация](screenshots/26-task3-filtering.png)

#### 27. Задание 3: сортировка

![Задание 3: сортировка](screenshots/27-task3-sorting.png)

#### 28. Задание 3: текстовый поиск

![Задание 3: поиск](screenshots/28-task3-search.png)

#### 29. Задание 3: валидация query-параметров

![Задание 3: валидация query](screenshots/29-task3-query-validation.png)

#### 30. Задание 3: статистика (агрегация MongoDB)

![Задание 3: статистика](screenshots/30-task3-stats.png)

#### 31. Задание 3: экспорт CSV и JSON

![Задание 3: экспорт CSV](screenshots/31-task3-export-csv.png)

#### 32. Задание 4: регистрация и дубликат email

![Задание 4: регистрация](screenshots/32-task4-register.png)

#### 33. Задание 4: вход и структура JWT

![Задание 4: вход и JWT](screenshots/33-task4-login.png)

#### 34. Задание 4: защищённый запрос с Bearer-токеном

![Задание 4: защищённый запрос](screenshots/34-task4-protected.png)

#### 35. Задание 4: 401 без токена и с refresh-токеном вместо access

![Задание 4: 401 Unauthorized](screenshots/35-task4-unauthorized.png)

#### 36. Задание 4: истёкший токен

![Задание 4: истёкший токен](screenshots/36-task4-expired.png)

#### 37. Задание 4: 403 при недостатке прав

![Задание 4: 403 Forbidden](screenshots/37-task4-forbidden.png)

#### 38. Задание 4: refresh, ротация, logout и отзыв токена

![Задание 4: refresh и logout](screenshots/38-task4-refresh.png)

#### 39. Задание 4: bcrypt-хэш пароля в БД

![Задание 4: bcrypt в БД](screenshots/39-task4-bcrypt.png)

#### 40. Задание 4: журнал попыток входа

![Задание 4: журнал попыток входа](screenshots/40-task4-login-attempts.png)

#### 41. Задание 4: rate limiting

![Задание 4: rate limiting](screenshots/41-task4-rate-limit.png)

#### 42. Задание 5: структура `tests`, `docker` и `.github/workflows`

![Задание 5: структура tests, docker, workflows](screenshots/42-task5-structure.png)

#### 43. Задание 5: генерация OpenAPI и миграции

![Задание 5: генерация OpenAPI](screenshots/43-task5-swagger-generate.png)

#### 44. Задание 5: Swagger UI и `/api-docs.json`

![Задание 5: Swagger UI и спецификация](screenshots/44-task5-swagger-ui.png)

#### 44a. Задание 5: Swagger UI в браузере

![Задание 5: Swagger UI в браузере](screenshots/task5-swagger-ui-browser.png)

#### 45. Задание 5: мониторинг `/health` и `/ready`

![Задание 5: health и ready](screenshots/45-task5-health.png)

#### 46. Задание 5: метрики Prometheus

![Задание 5: метрики Prometheus](screenshots/46-task5-metrics.png)

#### 47. Задание 5: JSON-логи winston и журнал сервера

![Задание 5: JSON-логи](screenshots/47-task5-logs-json.png)

#### 48. Задание 5: загрузка аватара и раздача `/uploads`

![Задание 5: аватар](screenshots/48-task5-avatar.png)

#### 49. Задание 5: импорт пользователей из JSON

![Задание 5: импорт JSON](screenshots/49-task5-import.png)

#### 50. Задание 5: soft delete

![Задание 5: soft delete](screenshots/50-task5-soft-delete.png)

#### 51. Задание 5: WebSocket-уведомления Change Stream

![Задание 5: WebSocket](screenshots/51-task5-websocket.png)

#### 52. Задание 5: события WebSocket в журнале сервера

![Задание 5: события WebSocket в логе](screenshots/52-task5-websocket-log.png)

#### 53. Задание 5: Dockerfile

![Задание 5: Dockerfile](screenshots/53-task5-dockerfile.png)

#### 54. Задание 5: Docker Compose

![Задание 5: docker-compose](screenshots/54-task5-compose-config.png)

#### 55. Задание 5: workflow CI/CD

![Задание 5: workflow CI/CD](screenshots/55-task5-ci-workflow.png)

#### 56. Автотесты: 93 пройдено, 0 провалено

![Автотесты 93/93](screenshots/56-tests.png)

#### 57. Покрытие тестами

![Покрытие тестами](screenshots/57-coverage.png)

#### 58. Линтер ESLint

![Линтер ESLint](screenshots/58-lint.png)

#### 59. Задание 5: CI/CD — успешные запуски workflow Lab24 CI/CD

![Задание 5: CI/CD — успешные запуски](screenshots/59-task5-ci-runs.png)

#### 60. Задание 5: CI/CD — job'ы и шаги (Lint, Tests, Docker, Deploy staging)

![Задание 5: CI/CD — job'ы](screenshots/60-task5-ci-jobs.png)

#### 61. Задание 5: CI/CD — deploy-staging: `docker compose up`, smoke-тесты и seed

![Задание 5: CI/CD — docker compose up](screenshots/61-task5-ci-docker-compose-up.png)

## Итоговые проверки

- `npm run lab24:task1` — сервер задания 1 на порту 3000, БД `lab24_478_task1`;
- `npm run lab24:start` — сервер заданий 2–5, БД `lab24_478`, WebSocket на 3001;
- `npm run lab24:migrate` — индексы и коллекция `migrations`;
- `npm run lab24:seed` — 100 пользователей, группы `478`/`479`/`480`,
  демо-аккаунты `admin`, `moderator`, `ivan.ivanov`, `maria.petrova`;
- `npm run lab24:swagger` — `lab24/docs/openapi.json`;
- `npm run lab24:test` — 7 сьютов, 93 теста, все проходят;
- `npm run lab24:test:coverage` — покрытие 94.1 / 81.88 / 91.63 / 95.1 %;
- `npm run lab24:lint` — 0 ошибок, 0 предупреждений;
- `docker compose -f lab24/docker/docker-compose.yml config` — конфигурация
  валидна;
- workflow `Lab24 CI/CD` — lint, тесты, сборка образа и `docker compose up`
  в GitHub Actions: все 4 job'а успешно (`#50169433673`, `65c530b`).

## Примечания

- Задание 1 намеренно использует отдельную БД `lab24_478_task1`: базовый
  CRUD не смешивается с основной коллекцией `users` заданий 2–5.
- В заданиях 2–5 `POST`, `PUT`, `DELETE` и загрузка аватара защищены JWT;
  `GET`-маршруты доступны без токена (кроме административных).
- Пароли демо-аккаунтов: `Admin478!`, `Moder478!`, `User478!` (seed).
- После seed демонстрационные регистрации и импорт добавляют пользователей;
  soft-deleted документы остаются в БД с `deleted_at` и `deleted_by`, но не
  возвращаются API.
- Для работы Change Stream и WebSocket MongoDB запущена как реплика-сет
  `rs0`; без реплика-сета WebSocket-уведомления недоступны.
