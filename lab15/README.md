# Лабораторная работа №15 — Koa.js

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Учебная группа:** ББМО-01-23
**Вариант:** 18

REST API на Koa.js: HTML-страница, CRUD пользователей и студентов,
фильтрация, поиск, сортировка и пагинация, middleware (логирование,
авторизация, обработка ошибок), валидация входных данных и статистика
по группам.

## Запуск

```bash
npm install
npm run lab15:start      # http://localhost:3000
npm run lab15:test       # 25 автотестов
```

## Соответствие заданиям

| Задание | Что реализовано |
|---|---|
| 1. Базовый сервер на Koa | `app.js`, `server.js`, порт 3000, HTML-страница `GET /` с данными студента и временем |
| 2. REST API пользователей | `GET/POST/PUT/DELETE /api/users`, `GET /api/users/:id`, `koa-bodyparser` для JSON |
| 3. Middleware | Логирование запросов, `GET /protected` с проверкой заголовка `Authorization`, централизованный обработчик ошибок, `GET /error`, JSON-ответы 404/500 |
| 4. URL и query-параметры | `GET /students` с `group`, `search`, `sort`, `limit`, `offset`; `GET /students/:id`; `GET /students/groups` |
| 5. Экспертный уровень | 50 детерминированно сгенерированных студентов, 5 групп, CRUD студентов, валидация полей, статистика по группам, 25 автотестов |

## Маршруты

### Страницы

- `GET /` — HTML-страница с информацией о ЛР, студенте, группе и времени.
- `GET /protected` — доступ только с заголовком `Authorization`.
- `GET /error` — проверка централизованного обработчика ошибок.

### Пользователи

- `GET /api/users` — список пользователей.
- `GET /api/users/:id` — один пользователь.
- `POST /api/users` — создание, тело `{ "name": "...", "group": "..." }`.
- `PUT /api/users/:id` — частичное обновление.
- `DELETE /api/users/:id` — удаление.

### Студенты

- `GET /students?group=ББМО-03-23&search=Иван&sort=-name&limit=5&offset=0`
  — объект `{ total, limit, offset, count, filters, students }`.
- `GET /students/:id` — один студент.
- `GET /students/groups` — статистика по группам: количество и средний курс.
- `POST /students` — создание, тело `{ "name": "...", "group": "...", "course": 1 }`.
- `PUT /students/:id` — частичное обновление.
- `DELETE /students/:id` — удаление.

Допустимая сортировка: `id`, `name`, `group`, `course` (с префиксом `-` — по убыванию).

## Примеры

```bash
# Список студентов с фильтрами
curl "http://localhost:3000/students?group=ББМО-01-23&sort=-name&limit=5"

# Создание студента
curl -X POST http://localhost:3000/students \
  -H "Content-Type: application/json" \
  -d '{"name":"Супринович Владислав","group":"ББМО-01-23","course":4}'

# Защищённый маршрут
curl http://localhost:3000/protected -H "Authorization: Bearer demo-token"
```

## Скриншоты

Выполнение запросов в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод сервера.

| Файл | Что показывает |
|---|---|
| `screenshots/01-server-start.png` | Запуск Koa-сервера на порту 3000, студент, группа, 50 студентов |
| `screenshots/02-home-page.png` | `GET /` — HTML-страница: статус, `Content-Type`, поля страницы |
| `screenshots/03-users-list.png` | `GET /api/users` — список пользователей |
| `screenshots/04-users-crud.png` | Создание, обновление и удаление пользователя |
| `screenshots/05-students-list.png` | Пагинация (`limit`, `offset`) и сортировка `-name` |
| `screenshots/06-students-filter.png` | Фильтр по группе и поиск по имени |
| `screenshots/07-student-by-id.png` | `GET /students/:id` — карточка студента |
| `screenshots/08-student-crud.png` | Создание, изменение и удаление студента |
| `screenshots/09-groups.png` | `GET /students/groups` — статистика по 5 группам |
| `screenshots/10-validation.png` | Валидация: 400 для пустого имени, `limit=1000` и неверного `sort` |
| `screenshots/11-errors.png` | 404 для несуществующего студента и маршрута, 500 для `/error` |
| `screenshots/12-protected.png` | `GET /protected`: 401 без заголовка и 200 с `Authorization` |
| `screenshots/13-tests.png` | Автотесты: «Пройдено: 25, провалено: 0» |


Все скриншоты получены в реальной консоли PowerShell на Windows 11 и встроены в отчёт.

#### 01. Запуск Koa-сервера на порту 3000, студент, группа, 50 студентов

![Запуск Koa-сервера на порту 3000, студент, группа, 50 студентов](screenshots/01-server-start.png)

#### 02. `GET /` — HTML-страница: статус, `Content-Type`, поля страницы

![`GET /` — HTML-страница: статус, `Content-Type`, поля страницы](screenshots/02-home-page.png)

#### 03. `GET /api/users` — список пользователей

![`GET /api/users` — список пользователей](screenshots/03-users-list.png)

#### 04. Создание, обновление и удаление пользователя

![Создание, обновление и удаление пользователя](screenshots/04-users-crud.png)

#### 05. Пагинация (`limit`, `offset`) и сортировка `-name`

![Пагинация (`limit`, `offset`) и сортировка `-name`](screenshots/05-students-list.png)

#### 06. Фильтр по группе и поиск по имени

![Фильтр по группе и поиск по имени](screenshots/06-students-filter.png)

#### 07. `GET /students/:id` — карточка студента

![`GET /students/:id` — карточка студента](screenshots/07-student-by-id.png)

#### 08. Создание, изменение и удаление студента

![Создание, изменение и удаление студента](screenshots/08-student-crud.png)

#### 09. `GET /students/groups` — статистика по 5 группам

![`GET /students/groups` — статистика по 5 группам](screenshots/09-groups.png)

#### 10. Валидация: 400 для пустого имени, `limit=1000` и неверного `sort`

![Валидация: 400 для пустого имени, `limit=1000` и неверного `sort`](screenshots/10-validation.png)

#### 11. 404 для несуществующего студента и маршрута, 500 для `/error`

![404 для несуществующего студента и маршрута, 500 для `/error`](screenshots/11-errors.png)

#### 12. `GET /protected`: 401 без заголовка и 200 с `Authorization`

![`GET /protected`: 401 без заголовка и 200 с `Authorization`](screenshots/12-protected.png)

#### 13. Автотесты: «Пройдено: 25, провалено: 0»

![Автотесты: «Пройдено: 25, провалено: 0»](screenshots/13-tests.png)

<!-- screenshots-gallery -->

## Структура

```text
lab15/
├── server.js                 # запуск Koa-сервера
├── app.js                    # сборка приложения и middleware
├── config.js                 # порт, студент, группа, количество студентов
├── middleware/
│   ├── logger.js             # логирование запросов
│   ├── auth.js               # проверка заголовка Authorization
│   └── error-handler.js      # централизованная обработка ошибок
├── routes/
│   ├── pages.js              # /, /protected, /error
│   ├── users.js              # /api/users
│   └── students.js           # /students
├── data/
│   ├── users.js              # пользователи
│   └── students.js           # генерация 50 студентов и операции
├── utils/
│   ├── http-error.js
│   ├── validate.js           # валидация пользователей и студентов
│   └── format.js
└── test-api.js               # 25 автотестов
```
