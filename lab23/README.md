# Лабораторная работа №23. Работа с MongoDB в Node.js

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Вариант:** 18

## Цель работы

Изучить работу с документной СУБД MongoDB через официальный драйвер `mongodb`
для Node.js: подключение через `MongoClient`, мониторинг heartbeat и обработку
ошибок, CRUD-операции и проекции, курсоры и потоковую обработку больших
коллекций, агрегационный pipeline с `$lookup`, индексы и `explain()`, текстовый
поиск, транзакции в реплика-сете, Change Streams, Read Preference, а также
построение слоя доступа к данным (DAO) и REST API на Koa с валидацией,
транзакциями, WebSocket-уведомлениями, кэшированием, метриками и
журналированием запросов.

## Технологии и окружение

- Node.js `v26.14.0`, npm `11.21.3`;
- MongoDB `7.0.14` (локальный реплика-сет `rs0` из одного узла);
- `mongodb` `^7.10.0` — официальный драйвер;
- `ws` `^8.23.2` — WebSocket-сервер и клиент для уведомлений Change Stream;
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
...
MONGO_HOST=localhost
MONGO_PORT=27017
MONGO_USER=student
MONGO_PASSWORD=student_password
MONGO_DB=lab23_478
MONGO_AUTH_SOURCE=lab23_478
MONGO_REPLICA_SET=rs0
MONGO_MAX_POOL_SIZE=10
MONGO_SERVER_SELECTION_TIMEOUT_MS=5000
MONGO_HEARTBEAT_FREQUENCY_MS=10000
PORT=3000
WS_PORT=3001
CACHE_TTL_MS=60000
BODY_LIMIT=100kb
STUDENT_GROUP=478
```

Строка подключения собирается из переменных `MONGO_*` в `buildMongoUri()`:

```
mongodb://student:<password>@localhost:27017/lab23_478?authSource=lab23_478&replicaSet=rs0
```

Локальный сервер MongoDB запускается как реплика-сет `rs0` с аутентификацией
(файл ключей `keyFile`) и прослушивает `127.0.0.1:27017`:

```bash
mongod --dbpath <data> --replSet rs0 --bind_ip 127.0.0.1 --port 27017 --auth --keyFile <keyfile>
# затем в mongosh от администратора:
rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })
use lab23_478
db.createUser({
  user: 'student',
  pwd: 'student478pass',
  roles: [
    { role: 'readWrite', db: 'lab23_478' },
    { role: 'dbAdmin', db: 'lab23_478' },
    { role: 'clusterMonitor', db: 'admin' }
  ]
})
```

База данных `lab23_478` создаётся лениво при первой вставке. Пользователь
`student` имеет права `readWrite` и `dbAdmin` только на `lab23_478`, а
`clusterMonitor` на `admin` нужен для `replSetGetStatus`/`listDatabases`.
В коде и демонстрациях используется учебная группа `478`, вторая группа для
проверки фильтрации — `479`, третья — `480`, справочник групп в задании 3 —
`478`–`482`.

## Структура

```
lab23/
├── lib/
│   ├── common.js               # группа, имя студента, форматирование, округление
│   ├── config.js               # чтение .env, URI, конфигурация MongoDB и приложения
│   ├── mongo.js                # createClient, connect, ping, информация о сервере
│   ├── errors.js               # AppError, классификация и маппинг ошибок MongoDB
│   ├── validation.js           # валидация студента, ObjectId, пагинации, фильтров
│   └── seed-students.js        # детерминированный генератор студентов (100 и 1 000 000)
├── task1/mongodb-connect.js    # задание 1: MongoClient, ping, heartbeat, ошибки
├── task2/mongodb-crud.js       # задание 2: INSERT, SELECT, UPDATE, DELETE, проекции
├── task3/mongodb-advanced.js   # задание 3: курсоры, память, агрегации, $lookup, индексы, текст
├── task4/mongodb-transactions.js # задание 4: реплика-сет, транзакции, Change Streams, read preference
├── task5/
│   ├── server.js               # точка входа Koa-сервера, WebSocket и Change Stream
│   ├── app.js                  # сборка приложения и middleware
│   ├── config/                 # конфигурация приложения
│   ├── models/                 # StudentModel: JSON Schema и коллекционный валидатор
│   ├── dao/                    # StudentDAO: CRUD, поиск, агрегации, batchCreate
│   ├── services/               # бизнес-логика, кэш, метрики
│   ├── controllers/            # обработчики HTTP-запросов
│   ├── middleware/             # БД, кэш, ошибки, журнал запросов
│   ├── routes/                 # маршруты /api/students, /health, /api/metrics
│   ├── streams/                # обработчик Change Stream
│   └── scripts/                # seed.js и ws-demo.js
├── tests/                      # автотесты (node:test, 60 проверок)
└── screenshots/                # скриншоты выполнения (45 файлов)
```

## Задание 1. Подключение к MongoDB

Файл `lab23/task1/mongodb-connect.js`, вспомогательные функции —
`lab23/lib/mongo.js` и `lab23/lib/config.js`. URI собирается из `.env`,
соединение открывается через `new MongoClient(uri, options)` и
`client.connect()`. Доступ к БД выполняется через `client.db(dbName)`
(легковесная операция, новый сокет не открывается), проверка соединения —
`db.command({ ping: 1 })`, закрытие — `client.close()`.

Секции запускаются через `--section=connect|info|heartbeat|error|all`:

```bash
node lab23/task1/mongodb-connect.js
node lab23/task1/mongodb-connect.js --section=connect
node lab23/task1/mongodb-connect.js --section=info
node lab23/task1/mongodb-connect.js --section=heartbeat
node lab23/task1/mongodb-connect.js --section=error
npm run lab23:task1
```

Демонстрируются:

- **Подключение.** Вывод версии, БД, пользователя и имени реплика-сета,
  пула соединений (`maxPoolSize=10`), результата `ping`, закрытие соединения.

```
=== Подключение к MongoDB ===
✔ Подключение установлено
Версия MongoDB: 7.0.14
База данных: lab23_478
Пользователь: student
Реплика-сет: rs0
=== Информация о сервере ===
Список БД:
- admin
- config
- lab23_478
- local
Коллекции в lab23_478:
- groups
- students
- students_big
- students_tx
=== Одиночное соединение и MongoClient ===
client.connect() открывает пул (maxPoolSize=10)
client.db('lab23_478') — легковесная операция без нового соединения
db.command({ ping: 1 }) = 1
✖ Соединение закрыто
```

- **Информация о сервере.** `buildInfo` (версия), `listDatabases()`
  (список БД), `listCollections()` (коллекции текущей БД), `hello`
  (реплика-сет и primary).

- **Heartbeat.** На `MongoClient` подписаны обработчики
  `serverHeartbeatSucceeded` и `serverHeartbeatFailed`; события выводятся с
  меткой времени, по итогам выводится число успешных heartbeat и ошибок.
  Драйвер сам переподключается при потере связи и продолжает слать heartbeat.

```
=== Heartbeat ===
[HEARTBEAT] Успешно: 2026-12-16T14:36:46.858Z
[HEARTBEAT] Успешно: 2026-12-16T14:36:49.374Z
[HEARTBEAT] Успешно: 2026-12-16T14:36:51.375Z
✔ Соединение стабильно (успешных heartbeat: 4, ошибок: 0)
✖ Соединение закрыто
```

- **Ошибки подключения.** Неверный пароль (`MongoServerError`, код 18),
  недоступный порт (`MongoServerSelectionError`, `ECONNREFUSED`) и
  некорректный URI (`MongoParseError`) преобразуются в понятные сообщения
  функцией `describeMongoError()`.

```
=== Ошибка подключения: неверный пароль ===
[AuthenticationFailed] Неверный логин или пароль пользователя student
Тип ошибки: MongoServerError, код: 18
=== Ошибка подключения: сервер недоступен ===
[ECONNREFUSED] Сервер MongoDB недоступен: localhost:27099
Тип ошибки: MongoServerSelectionError, код: —
=== Ошибка подключения: некорректный URI ===
[MongoParseError] Invalid scheme, expected connection string to start with "mongodb://" or "mongodb+srv://"
Тип ошибки: MongoParseError, код: —
```

## Задание 2. CRUD-операции

Файл `lab23/task2/mongodb-crud.js`. Используется коллекция `students` со
схемой документа:

```json
{
  "_id": "ObjectId",
  "name": "Иван Иванов",
  "group_name": "478",
  "course": 2,
  "grade": 4.5,
  "email": "ivan.ivanov@student.example",
  "created_at": "ISODate"
}
```

При создании коллекции создаётся индекс `group_name_1` по полю `group_name`.
Секции: `create|insert|select|filter|sort|page|update|delete|projection|all`.

```bash
node lab23/task2/mongodb-crud.js --section=all
node lab23/task2/mongodb-crud.js --section=insert
npm run lab23:task2
```

- **INSERT.** `insertOne(doc)` возвращает `insertedId`, `insertMany([...])` —
  `insertedCount` и `insertedIds`. В демонстрации вставляются 5 студентов
  (группы `478`, `479`, `480`).

```
=== Коллекция students (группа 478) ===
--- INSERT ---
✔ Вставлен: insertedId=6b22a252bfb7489451bf80ab
✔ Вставлено 4 документа: insertedIds={..., ..., ..., ...}
```

- **SELECT.** `find({})` возвращает курсор; демонстрируются все документы,
  фильтр `{ group_name: '478' }`, сортировка `{ grade: -1 }`, пагинация
  `skip(1).limit(2)` и `findOne({ _id })`.

```
--- SELECT ---
Все документы (5):
_id=..., name=Анна Соколова, group=480, course=2, grade=3.1, email=anna.sokolova@student.example
...
--- FIND с фильтром: группа 478 ---
Найдено документов: 3
_id=..., name=Ольга Кузнецова, group=478, course=3, grade=4.8, ...
--- FIND с сортировкой: grade по убыванию ---
Отсортировано документов: 5
...
--- FIND с пагинацией: skip=1, limit=2 ---
Всего документов: 5, на странице: 2
...
```

- **UPDATE.** Проверяются `matchedCount` и `modifiedCount` для `updateOne` и
  `updateMany` с операторами `$set`, `$inc`, `$push`, `$unset`.

```
--- UPDATE ---
✔ updateOne ($set grade=4.9): matchedCount=1, modifiedCount=1
✔ updateMany (group=478, $inc course+1): matchedCount=3, modifiedCount=3
✔ updateOne ($push tags): matchedCount=1, modifiedCount=1
✔ updateOne ($unset email): matchedCount=1, modifiedCount=1
```

- **DELETE.** `deleteMany({ grade: { $lt: 3.2 } })` и `deleteOne({ name: ... })`,
  проверка `deletedCount`.

```
--- DELETE ---
✔ deleteMany (grade < 3.2): deletedCount=1
✔ deleteOne (Пётр Смирнов): deletedCount=1
Осталось документов: 3
```

- **Проекции.** Выборка `{ name: 1, grade: 1, _id: 0 }` сравнивается с полной
  по объёму JSON.

```
--- ПРОЕКЦИИ ---
Полная выборка: 5 документов, 958 байт
Проекция { name, grade, _id: 0 }: 5 документов, 244 байт
✔ Экономия трафика: 74.5%
Пример проекции:
{ name: "Иван Иванов", grade: 4.5 }
{ name: "Мария Петрова", grade: 3.8 }
{ name: "Пётр Смирнов", grade: 4.2 }
```

## Задание 3. Курсоры, агрегации и большие данные

Файл `lab23/task3/mongodb-advanced.js`, генератор —
`lab23/lib/seed-students.js`, подготовка данных — `npm run lab23:prepare`
(создаёт коллекцию `students_big` на 1 000 000 документов и справочник
`groups` с группами `478`–`482`). Размер коллекции можно переопределить
переменной `LAB23_BIG_COUNT`. Секции:
`prepare|cursor|memory|aggregations|lookup|indexes|indexes-create|text|all`.

- **Курсоры.** `find({}, { batchSize: 1000 }).sort({ _id: 1 }).limit(10000)`
  обходится через `for await (const doc of cursor)` с замером пика памяти;
  отдельно показываются `cursor.next()` и `cursor.close()`.

```
=== Курсоры ===
Итерация через for await (batchSize=1000, limit=10000):
✔ Получено 10000 документов за 0.07 сек
Пик памяти: 87.1 МБ (heap 28.1 МБ)
Распределение по группам: 478=10000
cursor.next() по одному: Иван Иванов, Мария Иванов, Пётр Иванов
cursor.close(): курсор закрыт
```

- **Сравнение памяти.** Дочерний процесс с `--max-old-space-size=64`
  пытается загрузить всю коллекцию `students_big` через `toArray()` и падает
  с `JavaScript heap out of memory`; оценка требуемой памяти —
  `~179 МБ` при 1 000 000 документов, тогда как курсор обрабатывает потоково.

```
=== Сравнение памяти: toArray() vs курсор ===
Документов в students_big: 1000000
через toArray():
✖ Ошибка: JavaScript heap out of memory
Требуется ~179 МБ памяти (heap limit 64 МБ)
Детали: FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory
```

- **Агрегации.** `$group`, `$sort`, `$project`, `$limit` — средний балл по
  группам, количество студентов по курсам, топ-10 по оценке.

```
=== Агрегации ===
Средний балл по группам:
478: 3.85 (студентов: 400000)
479: 3.85 (студентов: 350000)
480: 3.85 (студентов: 250000)
Количество по курсам:
1 курс: 250000
2 курс: 250000
3 курс: 250000
4 курс: 250000
Топ-10 студентов по оценке:
5 — Анна Волкова (478)
...
```

- **`$lookup`.** JOIN студентов со справочником `groups` по `group_name` →
  `name`, с `$unwind` и `$project` куратора группы.

```
=== $lookup: JOIN с коллекцией groups ===
{ group_name: "478", students: 400000, avgGrade: 3.85, curator: "Иванов И.И." }
{ group_name: "479", students: 350000, avgGrade: 3.85, curator: "Петрова А.С." }
{ group_name: "480", students: 250000, avgGrade: 3.85, curator: "Смирнов В.П." }
```

- **Индексы и `explain()`.** Создаются `group_name_1`,
  составной `group_name_1_grade_-1`, уникальный `email_1` и текстовый
  `name_text`. Для запроса `find({ email })` сравнивается
  `explain('executionStats')` до и после создания индекса.

```
=== Создание индексов ===
✔ Создан индекс: group_name_1 ({ group_name: 1 })
✔ Создан составной индекс: group_name_1_grade_-1 ({ group_name: 1, grade: -1 })
✔ Создан уникальный индекс: email_1 ({ email: 1 }, unique: true)
✔ Создан текстовый индекс: name_text ({ name: "text" })
```

```
=== Индексы ===
Индекс email_1 удалён для сравнения
explain() без индекса:
stage: COLLSCAN
executionTimeMillis: 560
totalDocsExamined: 1000000
✔ Создан индекс: group_name_1
✔ Создан индекс: group_name_1_grade_-1
✔ Создан уникальный индекс: email_1
explain() с индексом:
stage: IXSCAN
executionTimeMillis: 6
totalDocsExamined: 1
✔ Ускорение в 93.3 раз
```

- **Текстовый поиск.** Текстовый индекс `name_text`, запрос
  `{ $text: { $search: "Иван" } }`, ранжирование по `$meta: 'textScore'`.

```
=== Текстовый поиск ===
Создан текстовый индекс: name_text
find({ $text: { $search: "Иван" } }):
Найдено: 100000 документов
Топ-1: score=0.75, name="Иван Волкова", group=479, grade=4.57
Топ-2: score=0.75, name="Иван Попова", group=478, grade=2.97
...
```

## Задание 4. Транзакции, реплика-сет и Change Streams

Файл `lab23/task4/mongodb-transactions.js`. Транзакции и Change Streams
требуют реплика-сета, поэтому MongoDB запущена с `--replSet rs0`, а статус
берётся из `replSetGetStatus` (при отсутствии прав — из `hello`). Секции:
`replica|success|rollback|verify|stream|read|all`.

- **Реплика-сет.** Статус набора, primary и список узлов.

```
=== Реплика-сет ===
✔ Реплика-сет: rs0
✔ Primary: 127.0.0.1:27017
✔ Вторичные: нет (один узел)
  127.0.0.1:27017 — PRIMARY, health=1
```

- **Успешная транзакция.** `client.startSession()`,
  `session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })`,
  две вставки и обновление с `{ session }`, `commitTransaction()`,
  `endSession()` в `finally`.

```
=== Транзакция (успех) ===
[SESSION] Начало
[BEGIN] Транзакция начата
[INSERT] Студент 1: Иван (_id=...)
[INSERT] Студент 2: Мария (_id=...)
[UPDATE] Студент 1: grade=4.8 (modifiedCount=1)
[COMMIT] Транзакция зафиксирована
[SESSION] Завершение
✔ Данные сохранены: документов=2, grade Ивана=4.8
```

- **Откат транзакции.** После вставки «Пётр» вставка дубликата по
  уникальному индексу `email_1` даёт `E11000 duplicate key`, вызывается
  `abortTransaction()`, и «Пётр» не сохраняется.

```
=== Транзакция (откат) ===
Подготовлено 2 документа вне транзакции
[BEGIN] Транзакция начата
[INSERT] Студент 3: Пётр
[INSERT] Студент 3 (дубликат): ✖ E11000 duplicate key
[ABORT] Транзакция отменена
[SESSION] Завершение
✔ Данные не сохранены: документов=2, Пётр=не добавлен
Проверка: студентов в БД = 2 (Пётр не добавлен)
```

- **Проверка данных после отката.** Отдельный запуск показывает содержимое
  `students_tx` после отменённой транзакции.

```
=== Проверка данных после отката ===
Документов в students_tx: 2
{ email: "tx-ivan@student.example", name: "Иван", grade: 4.8 }
{ email: "tx-maria@student.example", name: "Мария", grade: 4.4 }
Пётр: не добавлен
✔ После ABORT сохранены только данные до транзакции: 2 документа
```

- **Change Streams.** `collection.watch([], { fullDocument: 'updateLookup' })`,
  обработка через `for await (const change of stream)`, параллельно
  выполняются INSERT, UPDATE и DELETE, затем stream закрывается.

```
=== Change Streams ===
[WATCH] Отслеживание коллекции students_stream
[CHANGE] insert: { name: "Анна", _id: 6b22a24cd91debf3d1e38f71 }
[CHANGE] update: { _id: 6b22a24cd91debf3d1e38f71, grade: 5 }
Параллельно выполнены INSERT, UPDATE, DELETE
[CHANGE] delete: { _id: 6b22a24cd91debf3d1e38f71 }
[WATCH] Stream закрыт
```

- **Read Preference.** Перечислены режимы `primary`, `primaryPreferred`,
  `secondary`, `secondaryPreferred`, `nearest` и замерено среднее время
  чтения для `primary`, `secondaryPreferred` и `nearest` (в одноузловом
  реплика-сете вторичных узлов нет, поэтому чтение обслуживает primary).

```
=== Read Preference ===
Режимы чтения:
  primary              — только primary — строгая консистентность
  primaryPreferred     — primary, при недоступности — secondary
  secondary            — только secondary — разгрузка primary
  secondaryPreferred   — secondary, при недоступности — primary
  nearest              — ближайший узел по сети
Замер чтения (в реплика-сете нет вторичных узлов):
primary             : 0.74 мс (среднее из 10 запросов)
secondaryPreferred  : 0.45 мс (среднее из 10 запросов)
nearest             : 0.4 мс (среднее из 10 запросов)
```

## Задание 5. DAO и REST API на Koa.js с MongoDB

Файлы `lab23/task5/server.js` (точка входа) и `lab23/task5/app.js` (сборка
приложения). Архитектура разделена на слои: `routes` → `controllers` →
`services` → `dao` → `models` → MongoDB, плюс `middleware` (подключение БД,
кэш, обработка ошибок, журнал HTTP-запросов) и `streams` (Change Stream).

### Модель и валидация

`lab23/task5/models/student-model.js` содержит JSON Schema
`STUDENT_JSON_SCHEMA` (`$jsonSchema`) с полями `name` (строка 2–100),
`group_name` (`^[0-9]{3}$`), `course` (int 1–4), `grade` (double/int/null 0–5),
`email` (формат e-mail) и `created_at` (date). `StudentModel.ensureCollection()`
создаёт коллекцию с валидатором (`validationLevel: 'strict'`,
`validationAction: 'error'`) или обновляет его через `collMod`.
`ensureIndexes()` создаёт индексы `group_name_1`, `name_text` и уникальный
разреженный `email_1`.

Валидация выполняется на двух уровнях:

1. **Уровень приложения** — `lab23/lib/validation.js`: `validateCreateStudent`,
   `validateUpdateStudent`, `validateListOptions`, `validateSearchQuery`,
   `validateObjectId`. Ошибки имеют код `VALIDATION_ERROR` (HTTP 400).
2. **Уровень MongoDB** — коллекционный валидатор JSON Schema: даже прямая
   вставка в обход API с некорректным документом отклоняется сервером (код
   ошибки `121`), а API преобразует её в HTTP 400.

### Класс StudentDAO

`lab23/task5/dao/student-dao.js`:

| Метод | Назначение |
|---|---|
| `create(data)` | создание студента с валидацией (возвращает сохранённый документ) |
| `findById(id)` | поиск по `ObjectId` через `validateObjectId` |
| `findAll(options)` | фильтры `group_name`, `course`, `grade_min`, `grade_max`, сортировка, `skip`/`limit`, общее количество |
| `update(id, data)` | обновление переданных полей через `$set`, возврат `matchedCount`/`modifiedCount` и документа |
| `delete(id)` | удаление по `ObjectId` |
| `search(query)` | текстовый поиск `$text` с `$meta: 'textScore'` и ранжированием |
| `getStats()` | агрегации: всего, средний/минимальный/максимальный балл, по группам и курсам |
| `batchCreate(array, { session })` | массовая вставка через `insertMany` в переданной сессии |
| `count(filter)` / `drop()` | служебные методы |

Все операции DAO проходят через обёртку `createInstrumentedDb()`
(`middleware/database.js`), которая измеряет длительность, пишет журнал
операций и обновляет метрики.

### Запуск сервера и seed

```bash
npm run lab23:seed     # очистить students и загрузить 100 студентов (478/479/480)
npm run lab23:start    # или node lab23/task5/server.js
npm run lab23:ws-demo  # демонстрационный WebSocket-клиент
```

```
[INFO] MongoDB подключена: lab23_478
[INFO] Индексы созданы: group_name_1, name_text, email_1
[INFO] Группа: 478
[INFO] Koa-сервер на порту 3000
[INFO] WebSocket на порту 3001
[INFO] Change Stream запущен
```

### Эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| `GET` | `/health` | проверка состояния сервера, БД и реплика-сета |
| `GET` | `/api/students` | список с пагинацией, фильтрами и сортировкой |
| `GET` | `/api/students/stats` | агрегация: всего, средний/мин/макс балл, группы, курсы |
| `GET` | `/api/students/search?q=...` | текстовый поиск с релевантностью |
| `GET` | `/api/students/:id` | студент по `ObjectId` |
| `POST` | `/api/students` | создание студента (HTTP 201) |
| `PUT` | `/api/students/:id` | обновление полей студента |
| `DELETE` | `/api/students/:id` | удаление студента |
| `POST` | `/api/students/batch` | массовая вставка в транзакции |
| `GET` | `/api/cache/stats` | статистика кэша (`hits`, `misses`, `size`, `ttlSeconds`, `hitRate`) |
| `GET` | `/api/metrics` | метрики запросов и операций MongoDB |

Параметры списка студентов: `limit` (1–100, по умолчанию 10), `offset`,
`group_name`, `course`, `grade_min`, `grade_max`, `sortBy`
(`name`, `group_name`, `course`, `grade`, `created_at`), `sortOrder`
(`asc`, `desc`). Ответ списка содержит `data` и `pagination`
(`total`, `limit`, `offset`, `pages`).

Примеры запросов:

```bash
curl "http://localhost:3000/api/students?limit=3&group_name=478&sortBy=grade&sortOrder=desc"
curl "http://localhost:3000/api/students/stats"
curl "http://localhost:3000/api/students/search?q=%D0%98%D0%B2%D0%B0%D0%BD"
curl -X POST http://localhost:3000/api/students \
  -H "Content-Type: application/json" \
  -d '{"name":"Алексей Смирнов","group_name":"482","course":2,"grade":4.6}'
curl -X DELETE http://localhost:3000/api/students/<ObjectId>
```

### Транзакции

`POST /api/students/batch` принимает массив студентов (1–100), валидирует все
записи до начала транзакции, затем в сервисе `StudentService.createBatch()`
открывает сессию, вызывает `session.startTransaction()` с
`readConcern: snapshot` и `writeConcern: majority`, вставляет документы через
`dao.batchCreate(documents, { session })` и делает `commitTransaction()`.
При любой ошибке (например, дубликат `email`) выполняется
`abortTransaction()`, `session.endSession()` вызывается в `finally`, ответ
содержит `"transaction":"rolled_back"` и HTTP 409, а в коллекции не остаётся
частично вставленных документов. При успехе — HTTP 201 и
`{"inserted":N,"ids":[...],"transaction":"committed"}`.

### Change Streams + WebSocket

`lab23/task5/streams/change-stream.js` открывает `collection.watch([], { fullDocument: 'updateLookup', maxAwaitTimeMS: 500 })` на коллекции `students`
и через `for await` передаёт события в `server.js`, который рассылает их всем
подключённым WebSocket-клиентам на порту `3001` (`WS_PORT`). Формат
уведомления: `{ type: 'change', operationType, documentId, document, updatedFields, at }`.
Клиент `scripts/ws-demo.js` печатает приветствие, создаёт, обновляет и
удаляет студента через REST API и получает соответствующие события.

```
[WS] Подключен: сервис=lab23-mongodb-api, группа=478, БД=lab23_478
[WS] insert: { name: "WebSocket Студент", _id: 6b22a2854b0dbf7e5d9a9397 }
> POST /api/students → HTTP 201
[WS] update: { _id: 6b22a2854b0dbf7e5d9a9397, grade: 5 }
> PUT /api/students/6b22a2854b0dbf7e5d9a9397 → HTTP 200
> DELETE /api/students/6b22a2854b0dbf7e5d9a9397 → HTTP 200
[WS] delete: { _id: 6b22a2854b0dbf7e5d9a9397 }
✔ Все события Change Stream доставлены по WebSocket
```

### Кэширование, метрики и журналирование

- **Кэш.** In-memory `CacheService` (`services/cache-service.js`) с TTL 60 с
  (`CACHE_TTL_MS`) кэширует GET-запросы к `/api/students*`. Ключ — путь вместе
  со строкой запроса. Первый запрос получает `X-Cache: MISS`, повторный —
  `X-Cache: HIT`. Любое изменение (`POST`, `PUT`, `DELETE`, batch) сбрасывает
  кэш целиком. Статистика — `GET /api/cache/stats`.
- **Метрики.** `MetricsService` (`services/metrics-service.js`) считает
  операции MongoDB (`operations`, `avgOperationTime`, `errors`,
  `byOperation`), HTTP-запросы (`requests`, `httpErrors`, `avgResponseTime`),
  `cacheHitRate` и `uptimeSeconds`; отдаются по `GET /api/metrics`.
- **Журнал.** Обёртка `createInstrumentedDb()` пишет каждую операцию в консоль
  и в `lab23/task5/logs/queries.log`: время, группу `[478]`, операцию и
  коллекцию, длительность и код ошибки (например, `ERROR 11000`).
  HTTP-запросы журналируются middleware `request-logger`. Каталог
  `lab23/task5/logs/` исключён из репозитория через `.gitignore`.

```
[2026-12-16 17:38:55] [478] insertOne students (7.3ms)
[2026-12-16 17:38:55] [478] insertOne students (0.9ms) ERROR 11000
[2026-12-16 17:38:44] [478] insertMany students (2.2ms)
[2026-12-16 17:38:46] [478] insertMany students (1.5ms) ERROR 11000
```

### Обработка ошибок

Ошибки возвращаются в едином JSON-формате
`{"error":{"code":"...","message":"...","mongoCode":...,"mongoError":"..."}}`.

| Ситуация | HTTP | Код |
|---|---|---|
| некорректный JSON / тело запроса | 400 | `BAD_REQUEST` |
| ошибка валидации полей или `ObjectId` | 400 | `VALIDATION_ERROR` |
| валидатор коллекции MongoDB (код 121) | 400 | `VALIDATION_ERROR` |
| студент не найден | 404 | `STUDENT_NOT_FOUND` |
| неизвестный маршрут | 404 | `NOT_FOUND` |
| дубликат уникального `email` (код 11000) | 409 | `CONFLICT` |
| тело больше `100kb` | 413 | `PAYLOAD_TOO_LARGE` |
| неверные учётные данные / сервер недоступен | 503 | `SERVICE_UNAVAILABLE` |
| прочие ошибки | 500 | `INTERNAL_ERROR` |

Пример отката batch-транзакции при дубликате:

```
{"error":{"code":"CONFLICT","message":"Документ с такими данными уже существует","mongoError":"MongoBulkWriteError","mongoCode":11000},"transaction":"rolled_back"}
HTTP 409
```

## Скриншоты

Выполнение команд в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод.
Всего 45 скриншотов, покрывающих все пункты отчёта по заданиям 1–5.

| Файл | Что показывает |
|---|---|
| `screenshots/01-structure.png` | Структура проекта `lab23` |
| `screenshots/02-versions.png` | Версии Node.js и npm |
| `screenshots/03-env.png` | Шаблон `.env.example` с параметрами MongoDB |
| `screenshots/04-task1-connect.png` | Задание 1: подключение через `MongoClient` |
| `screenshots/05-task1-server.png` | Задание 1: информация о сервере, БД и коллекциях |
| `screenshots/06-task1-heartbeat.png` | Задание 1: события heartbeat |
| `screenshots/07-task1-error.png` | Задание 1: ошибки подключения (пароль, порт, URI) |
| `screenshots/08-task2-insert.png` | Задание 2: `insertOne` и `insertMany` с `insertedId`/`insertedIds` |
| `screenshots/09-task2-select.png` | Задание 2: `find({})` — все документы |
| `screenshots/10-task2-filter.png` | Задание 2: `find` с фильтром по группе `478` |
| `screenshots/11-task2-sort.png` | Задание 2: `find` с сортировкой по оценке |
| `screenshots/12-task2-page.png` | Задание 2: пагинация `skip`/`limit` |
| `screenshots/13-task2-update.png` | Задание 2: `updateOne`/`updateMany`, `$set`, `$inc`, `$push`, `$unset` |
| `screenshots/14-task2-delete.png` | Задание 2: `deleteOne` и `deleteMany` |
| `screenshots/15-task2-projection.png` | Задание 2: проекция и экономия трафика |
| `screenshots/16-task3-cursor.png` | Задание 3: курсор `for await`, `next()`, `close()` |
| `screenshots/17-task3-memory.png` | Задание 3: `toArray()` на 1 000 000 документов — out of memory |
| `screenshots/18-task3-aggregations.png` | Задание 3: агрегации (средний балл, курсы, топ-10) |
| `screenshots/19-task3-lookup.png` | Задание 3: `$lookup` с коллекцией `groups` |
| `screenshots/20-task3-indexes.png` | Задание 3: создание индексов |
| `screenshots/21-task3-explain.png` | Задание 3: `explain()` без индекса и с индексом |
| `screenshots/22-task3-text.png` | Задание 3: текстовый поиск и релевантность |
| `screenshots/23-task4-replica.png` | Задание 4: реплика-сет `rs0`, primary и узлы |
| `screenshots/24-task4-success.png` | Задание 4: успешная транзакция (2 INSERT + UPDATE + COMMIT) |
| `screenshots/25-task4-rollback.png` | Задание 4: откат транзакции при дубликате |
| `screenshots/26-task4-verify.png` | Задание 4: проверка данных после отката |
| `screenshots/27-task4-stream.png` | Задание 4: Change Stream — insert, update, delete |
| `screenshots/28-task4-read.png` | Задание 4: Read Preference и замеры чтения |
| `screenshots/29-task5-structure.png` | Задание 5: структура слоёв DAO и REST API |
| `screenshots/30-task5-seed.png` | Задание 5: seed коллекции `students` |
| `screenshots/31-task5-start.png` | Задание 5: запуск сервера, WebSocket, Change Stream, порты |
| `screenshots/32-task5-health.png` | Задание 5: `GET /health` |
| `screenshots/33-task5-list.png` | Задание 5: `GET /api/students` с пагинацией |
| `screenshots/34-task5-stats.png` | Задание 5: `GET /api/students/stats` (агрегация) |
| `screenshots/35-task5-search.png` | Задание 5: текстовый поиск `/api/students/search?q=Иван` |
| `screenshots/36-task5-cache.png` | Задание 5: кэш `MISS` → `HIT`, TTL 60 с |
| `screenshots/37-task5-create.png` | Задание 5: `POST /api/students` и инвалидация кэша |
| `screenshots/38-task5-update-delete.png` | Задание 5: `PUT`, `DELETE` и 404 |
| `screenshots/39-task5-batch.png` | Задание 5: batch-транзакция `COMMIT` и `ROLLBACK` |
| `screenshots/40-task5-errors.png` | Задание 5: ошибки API (400, 404, 409) |
| `screenshots/41-task5-websocket.png` | Задание 5: WebSocket-уведомления Change Stream |
| `screenshots/42-task5-change-log.png` | Задание 5: события Change Stream в логе сервера |
| `screenshots/43-task5-metrics.png` | Задание 5: `GET /api/metrics` и `/api/cache/stats` |
| `screenshots/44-task5-logs.png` | Задание 5: журнал операций MongoDB |
| `screenshots/45-tests.png` | Автотесты: 60 пройдено, 0 провалено |

#### 1. Структура проекта lab23

![Структура проекта lab23](screenshots/01-structure.png)

#### 2. Версии Node.js и npm

![Версии Node.js и npm](screenshots/02-versions.png)

#### 3. Шаблон `.env.example` с параметрами MongoDB

![Шаблон .env.example с параметрами MongoDB](screenshots/03-env.png)

#### 4. Задание 1: подключение через `MongoClient`

![Задание 1: подключение через MongoClient](screenshots/04-task1-connect.png)

#### 5. Задание 1: информация о сервере, БД и коллекциях

![Задание 1: информация о сервере, БД и коллекциях](screenshots/05-task1-server.png)

#### 6. Задание 1: события heartbeat

![Задание 1: события heartbeat](screenshots/06-task1-heartbeat.png)

#### 7. Задание 1: ошибки подключения

![Задание 1: ошибки подключения](screenshots/07-task1-error.png)

#### 8. Задание 2: `INSERT` с `insertedId`

![Задание 2: INSERT с insertedId](screenshots/08-task2-insert.png)

#### 9. Задание 2: `find({})` — все документы

![Задание 2: find всех документов](screenshots/09-task2-select.png)

#### 10. Задание 2: `find` с фильтром по группе 478

![Задание 2: find с фильтром по группе 478](screenshots/10-task2-filter.png)

#### 11. Задание 2: `find` с сортировкой

![Задание 2: find с сортировкой](screenshots/11-task2-sort.png)

#### 12. Задание 2: пагинация `skip`/`limit`

![Задание 2: пагинация skip/limit](screenshots/12-task2-page.png)

#### 13. Задание 2: `updateOne` и `updateMany`

![Задание 2: updateOne и updateMany](screenshots/13-task2-update.png)

#### 14. Задание 2: `deleteOne` и `deleteMany`

![Задание 2: deleteOne и deleteMany](screenshots/14-task2-delete.png)

#### 15. Задание 2: проекция

![Задание 2: проекция](screenshots/15-task2-projection.png)

#### 16. Задание 3: курсор `for await`

![Задание 3: курсор for await](screenshots/16-task3-cursor.png)

#### 17. Задание 3: ошибка `toArray()` на 1 000 000 документов

![Задание 3: ошибка toArray на 1 000 000 документов](screenshots/17-task3-memory.png)

#### 18. Задание 3: агрегации

![Задание 3: агрегации](screenshots/18-task3-aggregations.png)

#### 19. Задание 3: `$lookup`

![Задание 3: $lookup](screenshots/19-task3-lookup.png)

#### 20. Задание 3: создание индексов

![Задание 3: создание индексов](screenshots/20-task3-indexes.png)

#### 21. Задание 3: `explain()` без индекса и с индексом

![Задание 3: explain без индекса и с индексом](screenshots/21-task3-explain.png)

#### 22. Задание 3: текстовый поиск

![Задание 3: текстовый поиск](screenshots/22-task3-text.png)

#### 23. Задание 4: реплика-сет

![Задание 4: реплика-сет](screenshots/23-task4-replica.png)

#### 24. Задание 4: успешная транзакция

![Задание 4: успешная транзакция](screenshots/24-task4-success.png)

#### 25. Задание 4: откат транзакции

![Задание 4: откат транзакции](screenshots/25-task4-rollback.png)

#### 26. Задание 4: проверка данных после отката

![Задание 4: проверка данных после отката](screenshots/26-task4-verify.png)

#### 27. Задание 4: Change Stream с событиями

![Задание 4: Change Stream с событиями](screenshots/27-task4-stream.png)

#### 28. Задание 4: Read Preference

![Задание 4: Read Preference](screenshots/28-task4-read.png)

#### 29. Задание 5: структура проекта

![Задание 5: структура проекта](screenshots/29-task5-structure.png)

#### 30. Задание 5: seed коллекции students

![Задание 5: seed коллекции students](screenshots/30-task5-seed.png)

#### 31. Задание 5: запуск сервера

![Задание 5: запуск сервера](screenshots/31-task5-start.png)

#### 32. Задание 5: GET /health

![Задание 5: GET /health](screenshots/32-task5-health.png)

#### 33. Задание 5: GET /api/students с пагинацией

![Задание 5: GET /api/students с пагинацией](screenshots/33-task5-list.png)

#### 34. Задание 5: GET /api/students/stats

![Задание 5: GET /api/students/stats](screenshots/34-task5-stats.png)

#### 35. Задание 5: поиск с текстовым индексом

![Задание 5: поиск с текстовым индексом](screenshots/35-task5-search.png)

#### 36. Задание 5: кэш MISS → HIT

![Задание 5: кэш MISS → HIT](screenshots/36-task5-cache.png)

#### 37. Задание 5: POST /api/students

![Задание 5: POST /api/students](screenshots/37-task5-create.png)

#### 38. Задание 5: PUT и DELETE, затем 404

![Задание 5: PUT и DELETE, затем 404](screenshots/38-task5-update-delete.png)

#### 39. Задание 5: POST /api/students/batch с транзакцией

![Задание 5: POST /api/students/batch с транзакцией](screenshots/39-task5-batch.png)

#### 40. Задание 5: обработка ошибок API

![Задание 5: обработка ошибок API](screenshots/40-task5-errors.png)

#### 41. Задание 5: WebSocket-уведомления

![Задание 5: WebSocket-уведомления](screenshots/41-task5-websocket.png)

#### 42. Задание 5: Change Stream в логе сервера

![Задание 5: Change Stream в логе сервера](screenshots/42-task5-change-log.png)

#### 43. Задание 5: GET /api/metrics и статистика кэша

![Задание 5: GET /api/metrics и статистика кэша](screenshots/43-task5-metrics.png)

#### 44. Задание 5: журнал операций MongoDB

![Задание 5: журнал операций MongoDB](screenshots/44-task5-logs.png)

#### 45. Автотесты: 60 пройдено, 0 провалено

![Автотесты: 60 пройдено, 0 провалено](screenshots/45-tests.png)

<!-- screenshots-gallery -->

## Тестирование

```bash
npm run lab23:test
```

Тесты запускаются последовательно (`--test-concurrency=1`), так как используют
общую БД `lab23_478`. Задание 5 проверяется на отдельной коллекции
`students_test`, которая удаляется после тестов; коллекции заданий 2–4 также
очищаются. Результат: **60 тестов, 60 пройдено, 0 провалено**.

Проверяются:

- задание 1: сборка URI и конфигурация из `.env`, `isValidObjectId`,
  подключение и `ping`, `buildInfo`/`listDatabases`/`listCollections`,
  статус реплика-сета `rs0`, сообщения об ошибках аутентификации и
  `ECONNREFUSED`, маппинг дубликата в HTTP 409, вывод подключения и heartbeat;
- задание 2: создание коллекции и индекса `group_name_1`, `insertOne` и
  `insertMany`, `find` с фильтром, сортировкой и пагинацией, `$set`, `$inc`,
  `$push`, `$unset`, `deleteOne`/`deleteMany`, проекция, формат `logStudent`;
- задание 3: справочник групп `478`–`482`, генерация коллекции, повторный
  запуск без пересоздания, курсор `for await`, `toArray()` без ошибки на
  малом наборе, агрегации и `$lookup`, `explain()` до и после индекса
  (`totalDocsExamined` 500 → 1), текстовый индекс и релевантность;
- задание 4: статус реплики, успешная транзакция с `COMMIT`, откат при
  дубликате `E11000` с проверкой отсутствия данных, формат событий Change
  Stream, получение событий insert/update/delete, замеры Read Preference;
- задание 5: валидация всех полей и параметров списка, `CacheService` (TTL,
  hits/misses), `MetricsService`, генератор 100 студентов, `/health`,
  создание/чтение/обновление/удаление, 400/404/409, фильтры и пагинация,
  кэш `MISS`/`HIT` и инвалидация, текстовый поиск, статистика,
  batch-транзакции `COMMIT`/`ROLLBACK`, единый формат ошибок, метрики кэша и
  доставка событий Change Stream подписчику.

## Итоговые проверки

| Проверка | Команда |
|---|---|
| Задание 1 | `node lab23/task1/mongodb-connect.js` |
| Задание 2 | `node lab23/task2/mongodb-crud.js --section=all` |
| Задание 3, подготовка | `npm run lab23:prepare` |
| Задание 3 | `node lab23/task3/mongodb-advanced.js --section=all` |
| Задание 4 | `node lab23/task4/mongodb-transactions.js --section=all` |
| Задание 5, seed | `npm run lab23:seed` |
| Задание 5, сервер | `npm run lab23:start` |
| Задание 5, WebSocket | `npm run lab23:ws-demo` |
| Тесты | `npm run lab23:test` |

## Примечания

- Для запуска нужен работающий сервер MongoDB на `127.0.0.1:27017` в режиме
  реплика-сета `rs0` (обязательно для транзакций и Change Streams) с
  пользователем `student` и правами на БД `lab23_478`; параметры задаются в
  `.env` (шаблон — `.env.example`). Файл `.env` не коммитится.
- Демонстрации заданий 2–4 и скрипт seed пересоздают/очищают собственные
  коллекции (`students`, `students_big`, `students_tx`, `students_stream`),
  поэтому сервер задания 5 следует запускать после них (или перезапускать
  после пересоздания коллекции `students`, чтобы Change Stream не был
  инвалидирован).
- Каталог `lab23/task5/logs/` с журналом операций создаётся при запуске
  сервера и исключён из репозитория через `.gitignore`.
- Значения `_id`, время в журналах и измеренные показатели памяти/времени
  зависят от момента запуска и машины; структура данных, распределения
  студентов и логика заданий детерминированы.
