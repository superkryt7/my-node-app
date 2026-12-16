# Лабораторная работа №22. Работа с MySQL/MariaDB в Node.js

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Вариант:** 18

## Цель работы

Изучить взаимодействие Node.js с реляционной СУБД MySQL/MariaDB через
драйвер `mysql2`: одиночные соединения и пул соединений, выполнение CRUD-запросов,
параметризованные запросы и защиту от SQL-инъекций, обработку ошибок и
пересоздание пула, потоковое чтение больших выборок, транзакции с `COMMIT` и
`ROLLBACK`, построение слоя доступа к данным (DAO) с валидацией, пагинацией,
фильтрацией и статистикой, а также разработку REST API на Koa с миграциями,
кэшированием, метриками и журналированием SQL-запросов.

## Технологии и окружение

- Node.js `v26.14.0`, npm `11.21.3`;
- MariaDB `11.4.5` (совместима с MySQL, протокол и ошибки `ER_*`);
- `mysql2` — асинхронный драйвер с промисами и пулом соединений;
- `dotenv` — загрузка параметров подключения из `.env`;
- `koa`, `@koa/router`, `koa-bodyparser` — REST API (задание 5);
- `node:test` + `node:assert/strict` — автотесты.

Параметры подключения хранятся в файле `.env` в корне проекта (не попадает в
репозиторий). Шаблон — `.env.example`:

```
DB_HOST=localhost
DB_PORT=3306
DB_USER=student
DB_PASSWORD=student_password
DB_NAME=lab22_478
DB_POOL_LIMIT=10
DB_CONNECT_TIMEOUT_MS=5000
PORT=3000
CACHE_TTL_MS=60000
```

База данных `lab22_478` и пользователь `student` создаются скриптом
`lab22/setup.sql` (выполняется от администратора СУБД):

```bash
mysql -u root -p < lab22/setup.sql
```

Скрипт создаёт БД `lab22_478` в кодировке `utf8mb4` и выдаёт пользователю
`student` права только на неё. В коде и демонстрациях используется учебная
группа `478`, вторая группа для проверки фильтрации — `479`, справочник групп
в задании 5 — `478`–`482`.

## Структура

```
lab22/
├── setup.sql                   # создание БД lab22_478 и пользователя student
├── lib/
│   ├── common.js               # группа, имя студента, форматирование, округление
│   ├── config.js               # чтение .env, конфигурация БД и приложения
│   ├── database.js             # createConnection, createPool, обёртка пула
│   ├── errors.js               # AppError, классификация и маппинг ошибок MySQL
│   ├── validation.js           # валидация студента, группы, пагинации, фильтров
│   ├── pool-manager.js         # пересоздание пула при критических ошибках
│   └── seed-students.js        # детерминированный генератор 100 студентов
├── task1/mysql-connect.js      # задание 1: одиночное соединение и пул
├── task2/mysql-crud.js         # задание 2: CRUD, таблица, SQL-инъекции
├── task3/mysql-errors.js       # задание 3: ошибки, пул, stream, память, транзакции
├── task4/
│   ├── student-dao.js          # задание 4: класс StudentDAO
│   └── mysql-dao.js            # задание 4: демонстрации и генерация данных
├── task5/
│   ├── server.js               # точка входа Koa-сервера, миграции при старте
│   ├── app.js                  # сборка приложения и middleware
│   ├── config/                 # конфигурация приложения и пула
│   ├── models/                 # SQL-запросы (student-model, group-model)
│   ├── services/               # бизнес-логика, кэш, метрики
│   ├── controllers/            # обработчики HTTP-запросов
│   ├── middleware/             # БД, кэш, ошибки, журнал запросов
│   ├── routes/                 # маршруты /api/students, /api/groups, /health
│   ├── migrations/             # 001_create_students.sql, 002_create_groups.sql
│   └── scripts/                # migrate.js и seed.js
├── tests/                      # автотесты (node:test, 54 проверки)
└── screenshots/                # скриншоты выполнения
```

## Задание 1. Подключение к MySQL/MariaDB

Файл `lab22/task1/mysql-connect.js`. Создаётся одиночное соединение через
`mysql.createConnection(config)` и пул через `mysql.createPool` с лимитом
`10` соединений (`DB_POOL_LIMIT`). Для проверки выполняются запросы
`SELECT VERSION(), DATABASE(), CURRENT_USER()`, затем одиночное соединение
закрывается, а пул выполняет повторный запрос `SELECT 1` и корректно
завершается.

```bash
node lab22/task1/mysql-connect.js
npm run lab22:task1
```

```
=== Одиночное соединение ===
✔ Подключение установлено
Версия MySQL: 11.4.5-MariaDB
Текущая БД: lab22_478
Пользователь: student@localhost
✖ Соединение закрыто
=== Пул соединений ===
✔ Пул создан (лимит: 10)
Версия MySQL: 11.4.5-MariaDB
Текущая БД: lab22_478
Пользователь: student@localhost
Соединений в пуле: 10
Повторный запрос через пул: ✔ (SELECT 1 = 1)
✔ Пул готов к работе
```

При ошибке подключения выводится понятное сообщение, а код выхода равен `1`:

```
[ER_ACCESS_DENIED_ERROR] Неверный пароль для пользователя student
[ECONNREFUSED] Сервер недоступен: localhost:9999
```

## Задание 2. CRUD-операции

Файл `lab22/task2/mysql-crud.js`. Создаётся таблица `students`:

| Столбец | Тип | Описание |
|---|---|---|
| `id` | `INT AUTO_INCREMENT PRIMARY KEY` | идентификатор |
| `name` | `VARCHAR(100) NOT NULL` | ФИО студента |
| `group_name` | `VARCHAR(20) NOT NULL` | учебная группа |
| `course` | `INT NOT NULL` | курс |
| `grade` | `DECIMAL(3,2) NULL` | средний балл |
| `created_at` | `TIMESTAMP DEFAULT CURRENT_TIMESTAMP` | дата создания |

Движок `InnoDB`, кодировка `utf8mb4`. Добавлены уникальный ключ
`(group_name, name)` для демонстрации `ER_DUP_ENTRY` и индексы по группе и
оценке.

Демонстрируются все операции, каждая в отдельной секции:

```bash
node lab22/task2/mysql-crud.js --section=create|insert|select|update|delete|injection|all
npm run lab22:task2
```

- `INSERT` одного студента и нескольких одной вставкой (`insertId`,
  `affectedRows`).
- `SELECT` всех записей, фильтр по группе `478` с сортировкой по оценке,
  пагинация `LIMIT`/`OFFSET`.
- `UPDATE`: `affectedRows=1, changedRows=1` при изменении оценки и
  `affectedRows=1, changedRows=0` при повторной записи того же значения.
- `DELETE` одного студента и всех студентов группы `478`.
- SQL-инъекции: сравнение небезопасной конкатенации строк
  (`' OR '1'='1`) и параметризованного запроса с `?`.

```
=== SELECT ===
Все студенты:
id=1, name=Иван, group=478, grade=4.50
id=2, name=Мария, group=478, grade=3.80
id=3, name=Петр, group=478, grade=4.20
id=4, name=Ольга, group=479, grade=4.70
Студенты группы 478 (сортировка по grade):
id=1, name=Иван, grade=4.50
id=3, name=Петр, grade=4.20
id=2, name=Мария, grade=3.80
Пагинация (LIMIT 2):
  offset=0: 1:Иван, 2:Мария
  offset=2: 3:Петр, 4:Ольга

=== Защита от SQL-инъекции ===
Попытка инъекции: ' OR '1'='1
✖ Конкатенация строк: найдено 4 записей (утечка всех данных)
✔ Параметризованный запрос: найдено 0 записей
Опасный ввод: '; DROP TABLE students; --
✔ Параметризованный запрос безопасен (найдено 0), таблица students существует: да
```

## Задание 3. Обработка ошибок, пул, потоковое чтение, транзакции

Файл `lab22/task3/mysql-errors.js`, вспомогательный класс
`lab22/lib/pool-manager.js`. Секции запускаются через
`--section=network|auth|syntax|duplicate|null|foreign|pool|stream|memory|commit|rollback|all`.

- **Типы ошибок.** Сетевые (`ECONNREFUSED`, `ETIMEDOUT`,
  `PROTOCOL_CONNECTION_LOST`), аутентификация (`ER_ACCESS_DENIED_ERROR`),
  синтаксис (`ER_PARSE_ERROR`), дубликат (`ER_DUP_ENTRY`), `NULL` в `NOT NULL`
  (`ER_BAD_NULL_ERROR`), нарушение внешнего ключа (`ER_NO_REFERENCED_ROW_2`).
  Функция `classifyMysqlError` относит их к категориям `network`, `auth`,
  `syntax`, `conflict`, `constraint`.

```
=== Сетевые ошибки ===
[ECONNREFUSED] Сервер недоступен: localhost:9999
[ETIMEDOUT] Превышено время ожидания подключения к localhost:9999 (категория: network)
[PROTOCOL_CONNECTION_LOST] Соединение с сервером потеряно (категория: network)
=== Дублирование уникального ключа ===
[ER_DUP_ENTRY] Дублирование ключа: id=1
Категория: conflict
=== Нарушение внешнего ключа ===
[ER_NO_REFERENCED_ROW_2] Нарушение внешнего ключа: группа 999 не найдена
Категория: constraint
```

- **Обработка ошибок пула.** `PoolManager` подписывается на событие `error`
  пула. При критической ошибке (`PROTOCOL_CONNECTION_LOST`) старый пул
  закрывается, создаётся новый (поколение увеличивается), а запросы
  продолжают выполняться.

```
=== Обработка ошибок пула ===
Слушатель error установлен на пуле (поколение 1)
[POOL ERROR] PROTOCOL_CONNECTION_LOST
[POOL] Пересоздание пула...
[POOL] Пул пересоздан (поколение 2)
✔ Новый пул работает: SELECT 1 = 1
```

- **Потоковое чтение.** В таблицу `big_data` генерируются `100000` записей,
  чтение выполняется через `query(...).stream()` с событиями `data` и `end`,
  прогресс выводится каждые 10%. В отдельном дочернем процессе измеряется пик
  RSS для обычного `SELECT` (буферизация всех строк) и для `.stream()`.

```
=== Потоковый запрос ===
Таблица big_data готова: 100000 записей
Чтение 100000 записей через .stream()...
[STREAM] Получено: 10000 (10%)
[STREAM] Получено: 50000 (50%)
[STREAM] Получено: 100000 (100%)
✔ Обработано за 0.12 сек
Пик памяти: 62 МБ (прирост RSS: 7 МБ)

=== Сравнение памяти: SELECT целиком vs .stream() ===
SELECT целиком (буферизация): строк 100000, пик RSS 80 МБ, прирост +28.5 МБ, heap +18.4 МБ
.stream() по кускам: строк 100000, пик RSS 62.4 МБ, прирост +10.2 МБ, heap +3.9 МБ
✔ .stream() экономит память: 64% (в 2.79 раз меньше прироста RSS)
```

- **Транзакции.** Соединение берётся из пула (`getConnection()`), выполняется
  `beginTransaction()`, вставки и `commit()`. При дубликате третьей вставки
  выполняется `rollback()`, и в таблице не остаётся ни одной записи.

```
=== Транзакция ===
Начало транзакции
✔ INSERT 1 выполнен
✔ INSERT 2 выполнен
Commit выполнен
Соединение возвращено в пул
Проверка после COMMIT: записей в таблице = 2

=== Транзакция ===
Начало транзакции
✔ INSERT 1 выполнен
✔ INSERT 2 выполнен
✖ INSERT 3 не выполнен (дубликат)
Rollback выполнен
Соединение возвращено в пул
Проверка после ROLLBACK: записей в таблице = 0
```

## Задание 4. Класс StudentDAO

Файлы `lab22/task4/student-dao.js` и `lab22/task4/mysql-dao.js`. Класс
`StudentDAO` инкапсулирует SQL и принимает пул соединений:

| Метод | Назначение |
|---|---|
| `create(data)` | создание студента с валидацией |
| `findById(id)` | получение по идентификатору |
| `findAll(options)` | фильтры, сортировка, пагинация |
| `update(id, data)` | обновление переданных полей |
| `delete(id)` | удаление по идентификатору |
| `search(query)` | поиск по имени через `LIKE` с параметром |
| `getStats()` | общее количество, средний/минимальный/максимальный балл, группы и курсы |

Валидация: `name` — от 2 до 100 символов; `group_name` — ровно 3 цифры
(например, `478`); `course` — целое от 1 до 4; `grade` — число от 0 до 5 или
`NULL`. Все значения передаются через плейсхолдеры `?`, а имя столбца
сортировки выбирается только из белого списка `name`, `grade`, `created_at`.

Для демонстрации создаются 100 студентов: 40 в группе `478`, 35 в группе
`479`, 25 в группе `480`; по курсам — 30/35/20/15; среди имён есть три
студента с именем «Иван» для поиска. Генератор детерминирован.

```bash
node lab22/task4/mysql-dao.js --section=structure|create|pagination|filters|search|stats|all
npm run lab22:task4
```

```
=== StudentDAO (группа 478) ===
--- Фильтры и сортировка ---
findAll({ group_name: '478', course: 2 }):
Найдено: 14 студентов
findAll({ group_name: '479' }):
Найдено: 35 студентов
findAll({ grade_min: 4.0, grade_max: 5.0 }):
Найдено: 42 студентов
Комбинированный фильтр (478, курс 2, grade >= 4.0):
Найдено: 8 студентов
Сортировка по grade DESC (478, первые 3):
id=4, name=Пётр Петров, grade=5.00
id=6, name=Дмитрий Петров, grade=4.98
id=22, name=Пётр Кузнецов, grade=4.97
```

```
=== StudentDAO (группа 478) ===
--- Поиск ---
search('Иван'):
Найдено: 3 студента
id=1, name=Иван Иванов, group=478
id=15, name=Иван Петров, group=478
id=42, name=Иван Сидоров, group=479
```

```
=== StudentDAO (группа 478) ===
--- Статистика ---
Всего студентов: 	100
Средний балл: 	3.78
Минимальная оценка: 	2.50
Максимальная оценка: 	5.00
По группам:
478: 40
479: 35
480: 25
По курсам:
1 курс: 30
2 курс: 35
3 курс: 20
4 курс: 15
```

## Задание 5. REST API на Koa с миграциями, кэшем и метриками

Файл `lab22/task5/server.js` — точка входа, `app.js` — сборка приложения.
Архитектура разделена на слои: `routes` → `controllers` → `services` →
`models` → БД, плюс `middleware` (подключение БД, кэш, обработка ошибок, журнал
запросов).

### Миграции

SQL-файлы лежат в `lab22/task5/migrations/` и содержат секции `UP` и
`DOWN` (разделитель `-- DOWN`). Применённые миграции учитываются в таблице
`migrations`.

| Файл | Что создаёт |
|---|---|
| `001_create_students.sql` | таблицу `students` (InnoDB, utf8mb4, уникальный ключ `(group_name, name)`) |
| `002_create_groups.sql` | таблицу `groups` и базовые группы `478`–`482` |

```bash
npm run lab22:migrate            # применить все новые миграции
npm run lab22:migrate:rollback   # откатить последнюю миграцию
npm run migrate                  # то же, что lab22:migrate
npm run migrate:rollback         # то же, что lab22:migrate:rollback
node lab22/task5/scripts/migrate.js status
```

При старте сервер сам применяет недостающие миграции и пишет в журнал
`[INFO] Миграции применены: N`. Скрипт `scripts/seed.js` (`npm run lab22:seed`)
очищает `students` и загружает 100 демонстрационных студентов.

### Запуск сервера

```bash
npm run lab22:start
# или
node lab22/task5/server.js
```

```
[INFO] Пул MySQL создан (лимит: 10)
[INFO] Миграции применены: 2
[INFO] Группа: 478
[INFO] Koa-сервер запущен на порту 3000
```

### Эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| `GET` | `/health` | проверка состояния сервера |
| `GET` | `/api/students` | список с пагинацией, фильтрами и сортировкой |
| `GET` | `/api/students/stats` | статистика по оценкам, группам и курсам |
| `GET` | `/api/students/:id` | студент по идентификатору |
| `POST` | `/api/students` | создание студента (HTTP 201) |
| `PUT` | `/api/students/:id` | обновление полей студента |
| `DELETE` | `/api/students/:id` | удаление студента |
| `POST` | `/api/students/batch` | пакетное создание в одной транзакции |
| `GET` | `/api/groups` | список групп с числом студентов |
| `POST` | `/api/groups` | создание группы (HTTP 201) |
| `GET` | `/api/groups/:id/students` | студенты указанной группы |
| `GET` | `/api/cache/stats` | статистика кэша (`hits`, `misses`, `hitRate`, `ttlSeconds`) |
| `GET` | `/api/metrics` | метрики запросов (`queries`, `avgTime`, `errors`, `cacheHitRate`) |

Параметры списка студентов: `limit` (1–100, по умолчанию 10), `offset`,
`group_name`, `course`, `grade_min`, `grade_max`, `sortBy`
(`name`, `grade`, `created_at`), `sortOrder` (`asc`, `desc`).

Примеры запросов:

```bash
curl "http://localhost:3000/api/students?limit=3&group_name=478&sortBy=grade&sortOrder=desc"
curl "http://localhost:3000/api/students/stats"
curl "http://localhost:3000/api/groups/1/students?limit=2"
curl -X POST http://localhost:3000/api/students \
  -H "Content-Type: application/json" \
  -d '{"name":"Алексей Смирнов","group_name":"482","course":2,"grade":4.6}'
curl -X DELETE http://localhost:3000/api/students/1
```

### Кэширование

GET-запросы к `/api/students*` и `/api/groups*` кэшируются в памяти на 60 секунд
(`CACHE_TTL_MS`). Ключ — путь вместе со строкой запроса. Первый запрос получает
заголовок `X-Cache: MISS`, повторный — `X-Cache: HIT`. Любое изменение данных
(`POST`, `PUT`, `DELETE`, batch) сбрасывает кэш целиком. Статистика доступна в
`/api/cache/stats`.

### Обработка ошибок и транзакции

Ошибки возвращаются в едином JSON-формате
`{"error":{"code":"...","message":"...","mysqlCode":"..."}}`.

| Ситуация | HTTP | Код | `mysqlCode` |
|---|---|---|---|
| некорректный JSON / тело запроса | 400 | `BAD_REQUEST` | — |
| ошибка валидации полей | 400 | `VALIDATION_ERROR` | — |
| группа не найдена в справочнике | 400 | `GROUP_NOT_FOUND` | — |
| студент или группа не найдены | 404 | `STUDENT_NOT_FOUND` / `GROUP_NOT_FOUND` | — |
| неизвестный маршрут | 404 | `NOT_FOUND` | — |
| тело больше `100kb` | 413 | `PAYLOAD_TOO_LARGE` | — |
| дубликат уникального ключа | 409 | `CONFLICT` | `ER_DUP_ENTRY` |
| нарушение внешнего ключа | 400 | `BAD_REQUEST` | `ER_NO_REFERENCED_ROW_2` |
| ошибка синтаксиса SQL | 500 | `DATABASE_ERROR` | `ER_PARSE_ERROR` |
| сервер СУБД недоступен | 503 | `SERVICE_UNAVAILABLE` | `ECONNREFUSED` |
| потеря соединения | 503 | `SERVICE_UNAVAILABLE` | `PROTOCOL_CONNECTION_LOST` / `ETIMEDOUT` |

`POST /api/students/batch` принимает массив студентов (до 100), проверяет все
записи и справочник групп до начала транзакции, затем вставляет их в одной
транзакции. При ошибке на любой вставке выполняется `ROLLBACK`, ответ содержит
`"transaction":"rolled_back"`, и в таблице не остаётся частично добавленных
строк. При успехе — HTTP 201 и `{"created":N,"transaction":"committed"}`.

### Журналирование и метрики

Каждый запрос к БД перехватывается обёрткой `createInstrumentedDb`: в консоль и
в файл `lab22/task5/logs/queries.log` пишется время, группа `[478]`,
SQL-запрос с подставленными параметрами, длительность и код ошибки при её
наличии. Транзакции отмечаются строками `BEGIN TRANSACTION`, `COMMIT`,
`ROLLBACK`. Каталог `lab22/task5/logs/` исключён из репозитория через
`.gitignore`. Метрики запросов (`queries`, `avgTime`, `errors`, `cacheHitRate`)
отдаются по `/api/metrics`.

Пример строк журнала:

```
[2026-12-15 22:17:21] [478] BEGIN TRANSACTION
[2026-12-15 22:17:21] [478] COMMIT
[2026-12-15 22:17:23] [478] INSERT INTO students (name, group_name, course, grade) VALUES ('Анна', '478', 2, 4.7) (0.4ms) ERROR ER_DUP_ENTRY
[2026-12-15 22:17:23] [478] ROLLBACK
[2026-12-15 22:17:32] [478] SELECT id, name, created_at FROM groups WHERE name = '478' (0.4ms)
```

## Скриншоты

Выполнение команд в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод.

| Файл | Что показывает |
|---|---|
| `screenshots/01-structure.png` | Структура проекта `lab22` |
| `screenshots/02-versions.png` | Версии Node.js и npm |
| `screenshots/03-env.png` | Шаблон `.env.example` и статус миграций |
| `screenshots/04-task1-run.png` | Задание 1: одиночное соединение и пул |
| `screenshots/05-task1-error.png` | Задание 1: ошибки подключения |
| `screenshots/06-task2-create-insert.png` | Задание 2: создание таблицы и `INSERT` |
| `screenshots/07-task2-select.png` | Задание 2: `SELECT`, фильтр, сортировка, пагинация |
| `screenshots/08-task2-update.png` | Задание 2: `UPDATE` и `changedRows` |
| `screenshots/09-task2-delete.png` | Задание 2: `DELETE` |
| `screenshots/10-task2-injection.png` | Задание 2: защита от SQL-инъекций |
| `screenshots/11-task3-errors.png` | Задание 3: сетевые ошибки, аутентификация, синтаксис |
| `screenshots/12-task3-constraints.png` | Задание 3: дубликаты, `NULL`, внешний ключ |
| `screenshots/13-task3-pool.png` | Задание 3: пересоздание пула |
| `screenshots/14-task3-stream.png` | Задание 3: потоковое чтение 100 000 строк |
| `screenshots/15-task3-memory.png` | Задание 3: сравнение памяти `SELECT` и `.stream()` |
| `screenshots/16-task3-commit.png` | Задание 3: транзакция `COMMIT` |
| `screenshots/17-task3-rollback.png` | Задание 3: транзакция `ROLLBACK` |
| `screenshots/18-task4-structure.png` | Задание 4: структура `StudentDAO` |
| `screenshots/19-task4-create.png` | Задание 4: создание и валидация |
| `screenshots/20-task4-pagination.png` | Задание 4: пагинация |
| `screenshots/21-task4-filters.png` | Задание 4: фильтры и сортировка |
| `screenshots/22-task4-search.png` | Задание 4: поиск по имени |
| `screenshots/23-task4-stats.png` | Задание 4: статистика |
| `screenshots/24-task5-migrate.png` | Задание 5: откат и применение миграций, seed |
| `screenshots/25-task5-start.png` | Задание 5: запуск сервера и журнал SQL |
| `screenshots/26-task5-health.png` | Задание 5: `GET /health` |
| `screenshots/27-task5-list.png` | Задание 5: список студентов с фильтром и сортировкой |
| `screenshots/28-task5-stats.png` | Задание 5: `GET /api/students/stats` |
| `screenshots/29-task5-cache.png` | Задание 5: кэш `MISS` → `HIT` |
| `screenshots/30-task5-groups.png` | Задание 5: `GET /api/groups` |
| `screenshots/31-task5-group-students.png` | Задание 5: студенты группы через `/api/groups/:id/students` |
| `screenshots/32-task5-create.png` | Задание 5: создание студента |
| `screenshots/33-task5-update-delete.png` | Задание 5: обновление, удаление и 404 |
| `screenshots/34-task5-batch.png` | Задание 5: batch-транзакция `COMMIT` и `ROLLBACK` |
| `screenshots/35-task5-errors.png` | Задание 5: обработка ошибок API |
| `screenshots/36-task5-sql-log.png` | Задание 5: журнал SQL-запросов и транзакций |
| `screenshots/37-task5-metrics.png` | Задание 5: метрики и статистика кэша |
| `screenshots/38-tests.png` | Автотесты: 54 пройдено, 0 провалено |

#### 1. Структура проекта lab22

![Структура проекта lab22](screenshots/01-structure.png)

#### 2. Версии Node.js и npm

![Версии Node.js и npm](screenshots/02-versions.png)

#### 3. Шаблон `.env.example` и статус миграций

![Шаблон .env.example и статус миграций](screenshots/03-env.png)

#### 4. Задание 1: одиночное соединение и пул

![Задание 1: одиночное соединение и пул](screenshots/04-task1-run.png)

#### 5. Задание 1: ошибки подключения

![Задание 1: ошибки подключения](screenshots/05-task1-error.png)

#### 6. Задание 2: создание таблицы и `INSERT`

![Задание 2: создание таблицы и INSERT](screenshots/06-task2-create-insert.png)

#### 7. Задание 2: `SELECT`, фильтр, сортировка, пагинация

![Задание 2: SELECT, фильтр, сортировка, пагинация](screenshots/07-task2-select.png)

#### 8. Задание 2: `UPDATE` и `changedRows`

![Задание 2: UPDATE и changedRows](screenshots/08-task2-update.png)

#### 9. Задание 2: `DELETE`

![Задание 2: DELETE](screenshots/09-task2-delete.png)

#### 10. Задание 2: защита от SQL-инъекций

![Задание 2: защита от SQL-инъекций](screenshots/10-task2-injection.png)

#### 11. Задание 3: сетевые ошибки, аутентификация, синтаксис

![Задание 3: сетевые ошибки, аутентификация, синтаксис](screenshots/11-task3-errors.png)

#### 12. Задание 3: дубликаты, `NULL`, внешний ключ

![Задание 3: дубликаты, NULL, внешний ключ](screenshots/12-task3-constraints.png)

#### 13. Задание 3: пересоздание пула

![Задание 3: пересоздание пула](screenshots/13-task3-pool.png)

#### 14. Задание 3: потоковое чтение 100 000 строк

![Задание 3: потоковое чтение 100 000 строк](screenshots/14-task3-stream.png)

#### 15. Задание 3: сравнение памяти `SELECT` и `.stream()`

![Задание 3: сравнение памяти SELECT и .stream()](screenshots/15-task3-memory.png)

#### 16. Задание 3: транзакция `COMMIT`

![Задание 3: транзакция COMMIT](screenshots/16-task3-commit.png)

#### 17. Задание 3: транзакция `ROLLBACK`

![Задание 3: транзакция ROLLBACK](screenshots/17-task3-rollback.png)

#### 18. Задание 4: структура `StudentDAO`

![Задание 4: структура StudentDAO](screenshots/18-task4-structure.png)

#### 19. Задание 4: создание и валидация

![Задание 4: создание и валидация](screenshots/19-task4-create.png)

#### 20. Задание 4: пагинация

![Задание 4: пагинация](screenshots/20-task4-pagination.png)

#### 21. Задание 4: фильтры и сортировка

![Задание 4: фильтры и сортировка](screenshots/21-task4-filters.png)

#### 22. Задание 4: поиск по имени

![Задание 4: поиск по имени](screenshots/22-task4-search.png)

#### 23. Задание 4: статистика

![Задание 4: статистика](screenshots/23-task4-stats.png)

#### 24. Задание 5: откат и применение миграций, seed

![Задание 5: откат и применение миграций, seed](screenshots/24-task5-migrate.png)

#### 25. Задание 5: запуск сервера и журнал SQL

![Задание 5: запуск сервера и журнал SQL](screenshots/25-task5-start.png)

#### 26. Задание 5: `GET /health`

![Задание 5: GET /health](screenshots/26-task5-health.png)

#### 27. Задание 5: список студентов с фильтром и сортировкой

![Задание 5: список студентов с фильтром и сортировкой](screenshots/27-task5-list.png)

#### 28. Задание 5: `GET /api/students/stats`

![Задание 5: GET /api/students/stats](screenshots/28-task5-stats.png)

#### 29. Задание 5: кэш `MISS` → `HIT`

![Задание 5: кэш MISS → HIT](screenshots/29-task5-cache.png)

#### 30. Задание 5: `GET /api/groups`

![Задание 5: GET /api/groups](screenshots/30-task5-groups.png)

#### 31. Задание 5: студенты группы через `/api/groups/:id/students`

![Задание 5: студенты группы через /api/groups/:id/students](screenshots/31-task5-group-students.png)

#### 32. Задание 5: создание студента

![Задание 5: создание студента](screenshots/32-task5-create.png)

#### 33. Задание 5: обновление, удаление и 404

![Задание 5: обновление, удаление и 404](screenshots/33-task5-update-delete.png)

#### 34. Задание 5: batch-транзакция `COMMIT` и `ROLLBACK`

![Задание 5: batch-транзакция COMMIT и ROLLBACK](screenshots/34-task5-batch.png)

#### 35. Задание 5: обработка ошибок API

![Задание 5: обработка ошибок API](screenshots/35-task5-errors.png)

#### 36. Задание 5: журнал SQL-запросов и транзакций

![Задание 5: журнал SQL-запросов и транзакций](screenshots/36-task5-sql-log.png)

#### 37. Задание 5: метрики и статистика кэша

![Задание 5: метрики и статистика кэша](screenshots/37-task5-metrics.png)

#### 38. Автотесты: 54 пройдено, 0 провалено

![Автотесты: 54 пройдено, 0 провалено](screenshots/38-tests.png)

<!-- screenshots-gallery -->

## Тестирование

```bash
npm run lab22:test
```

Тесты запускаются последовательно (`--test-concurrency=1`), так как используют
общую БД `lab22_478`; временные данные создаются с префиксом `Тест` и удаляются
после проверок. Результат: **54 теста, 54 пройдено, 0 провалено**.

Проверяются:

- задание 1: параметры из `.env`, одиночное соединение и пул с лимитом 10,
  формат вывода, ошибки `ER_ACCESS_DENIED_ERROR` и `ECONNREFUSED`;
- задание 2: структура таблицы (`InnoDB`, `utf8mb4`), `INSERT`, `SELECT` с
  фильтром/сортировкой/пагинацией, `UPDATE` (`affectedRows`/`changedRows`),
  `DELETE`, защита от SQL-инъекций;
- задание 3: классификация ошибок, сетевые/auth/syntax/duplicate/null/
  foreign-key ошибки, пересоздание пула, генерация и потоковое чтение 100 000
  строк, сравнение памяти, транзакции `COMMIT` и `ROLLBACK`;
- задание 4: генератор 100 студентов и распределения, валидация всех полей,
  `NULL` в `grade`, пагинация, комбинированные фильтры, сортировка по
  `name`/`grade`/`created_at`, поиск и защита от инъекций, `update`/`delete`,
  статистика, отклонение некорректных параметров;
- задание 5: маппинг ошибок MySQL в HTTP-статусы, валидация группы, TTL и
  инвалидация кэша, миграции `UP`/`DOWN`, `/health`, пагинация и кэш
  `MISS`/`HIT`, статистика, 404/400, справочник групп и студенты группы,
  полный CRUD с инвалидацией кэша, batch-транзакции `COMMIT`/`ROLLBACK`,
  метрики, SQL-журнал, сохранность таблицы после инъекции, `413` и `404` в JSON.

## Итоговые проверки

| Проверка | Команда |
|---|---|
| Задание 1 | `node lab22/task1/mysql-connect.js` |
| Задание 2 | `node lab22/task2/mysql-crud.js --section=all` |
| Задание 3 | `node lab22/task3/mysql-errors.js --section=all` |
| Задание 4 | `node lab22/task4/mysql-dao.js --section=all` |
| Задание 5, миграции | `npm run lab22:migrate`, `npm run lab22:migrate:rollback` |
| Задание 5, seed | `npm run lab22:seed` |
| Задание 5, сервер | `npm run lab22:start` |
| Тесты | `npm run lab22:test` |

## Примечания

- Для запуска нужен установленный и работающий сервер MariaDB/MySQL на
  `127.0.0.1:3306` с БД `lab22_478` и пользователем `student` (см.
  `lab22/setup.sql`). Пароль в `.env` должен совпадать с паролем пользователя.
- Файл `.env` не коммитится; в репозитории есть только `.env.example`.
- Каталог `lab22/task5/logs/` с журналом SQL-запросов создаётся при запуске
  сервера и исключён из репозитория через `.gitignore`.
- Пул в приложении — единый на процесс, лимит `10` соединений; при старте
  сервер применяет недостающие миграции, поэтому повторный запуск безопасен.
- Значения `id`, время в журналах и измеренные показатели памяти зависят от
  момента запуска и машины; структура данных и распределения студентов
  детерминированы.
