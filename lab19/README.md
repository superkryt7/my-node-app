# Лабораторная работа №19. Исследование методов работы модуля Events

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Учебная группа:** ББМО-01-23
**Вариант:** 18

## Цель работы

Сформировать умение анализировать методы работы модуля `events`: создавать
`EventEmitter`, управлять подписками, наследовать собственные классы от
`EventEmitter`, использовать специальные события `newListener` и
`removeListener`, а также строить полноценную шину событий с приоритетами,
wildcard-подписками и метриками.

## Структура

```
lab19/
├── lib/common.js                # группа, время, склонения и общие функции
├── task1/events-basic.js        # задание 1: EventEmitter и emit()
├── task2/events-once.js         # задание 2: on, once и управление подписками
├── task3/events-class.js        # задание 3: DatabaseConnection extends EventEmitter
├── task4/events-advanced.js     # задание 4: newListener, removeListener, плагины
├── task5/event-bus.js           # задание 5: EventBus, метрики и HTTP /metrics
├── tests/                       # автотесты (node:test)
└── screenshots/                 # скриншоты выполнения
```

Внешние зависимости не требуются — используются только встроенные модули
`events`, `http`, `os` и стандартная библиотека Node.js.

## Задание 1. Простой EventEmitter

Файл `lab19/task1/events-basic.js`. Создаётся экземпляр `EventEmitter`,
регистрируются слушатели `greet`, `info` и `bye`, затем события эмитятся
по очереди.

```bash
node lab19/task1/events-basic.js
node lab19/task1/events-basic.js --only events   # только вывод событий
node lab19/task1/events-basic.js --only emit     # только значения emit()
```

Показано возвращаемое значение `emit()`: `true`, если на событие были
подписчики, и `false` для события `unknown`, на которое никто не подписан.

```
[greet] Привет, Иван!
[info] Группа: ББМО-01-23
[bye] До свидания!
Событие "unknown" без слушателей: false
Событие "greet" со слушателями: true
```

## Задание 2. Методы on, once и управление подписками

Файл `lab19/task2/events-once.js`.

```bash
node lab19/task2/events-once.js                  # все разделы
node lab19/task2/events-once.js --only once      # on против once
node lab19/task2/events-once.js --only count     # listenerCount и listeners
node lab19/task2/events-once.js --only remove    # removeListener и removeAllListeners
node lab19/task2/events-once.js --only order     # порядок вызова
```

Что демонстрируется:

- `on` вызывается при каждом событии — 3 вызова из 3 эмиссий;
- `once` вызывается только один раз — 1 вызов из 3 эмиссий;
- `addListener` — синоним `on` для добавления слушателя;
- `listenerCount('demo')` — количество подписчиков, `listeners('demo')` —
  массив функций-слушателей;
- `removeListener('demo', fn)` удаляет одного слушателя,
  `removeAllListeners('demo')` — всех;
- слушатели вызываются в порядке добавления, первый слушатель содержит
  номер учебной группы `ББМО-01-23`.

## Задание 3. Наследование от EventEmitter

Файл `lab19/task3/events-class.js`. Класс `DatabaseConnection` расширяет
`EventEmitter` и сообщает о своей работе событиями.

```bash
node lab19/task3/events-class.js              # класс, сценарий и ошибка
node lab19/task3/events-class.js --only class # описание класса
node lab19/task3/events-class.js --only run   # connect / query / close
node lab19/task3/events-class.js --only error # обработка error
node lab19/task3/events-class.js --crash      # падение без слушателя error
```

Методы и события:

| Метод | Событие | Назначение |
|---|---|---|
| `connect()` | `connect` | установка соединения |
| `query(sql)` | `query` | выполнение запроса и результат |
| `close()` | `close` | закрытие соединения |
| `error(message)` | `error` | эмиссия ошибки |

Событие `error` имеет специальный статус: если на него нет ни одного
слушателя, `emit('error')` выбрасывает исключение и процесс завершается
с ошибкой. Это показано флагом `--crash`: скрипт печатает шаги и падает
с `Unhandled 'error' event`, код возврата — `1`. В обычном режиме слушатель
подключён, поэтому ошибка `Connection timeout` просто логируется.

## Задание 4. Специальные события и система плагинов

Файл `lab19/task4/events-advanced.js`.

```bash
node lab19/task4/events-advanced.js                  # все разделы
node lab19/task4/events-advanced.js --only new       # newListener
node lab19/task4/events-advanced.js --only remove    # removeListener
node lab19/task4/events-advanced.js --only plugins   # система плагинов
node lab19/task4/events-advanced.js --only leak      # рост числа слушателей
node lab19/task4/events-advanced.js --only async     # асинхронные слушатели
```

Что демонстрируется:

1. `newListener` срабатывает до добавления слушателя и получает имя события
   и функцию; используется для логирования подписок.
2. `removeListener` срабатывает после удаления слушателя и используется для
   очистки ресурсов.
3. `PluginManager extends EventEmitter`: `register()` подписывает обработчик
   плагина и эмитит `plugin:registered`, `unregister()` отписывает его и
   эмитит `plugin:removed`.
4. Утечка памяти: 10 слушателей → добавление 1000 → `1010`, затем
   `removeAllListeners()` возвращает `0`. Лимит поднят через
   `setMaxListeners(2000)`, чтобы показать рост без служебного предупреждения.
5. Асинхронные слушатели: `emit()` не ждёт `async`-функцию, `setImmediate`
   выполняет отложенный код, а завершение асинхронного слушателя приходит
   примерно через 100 мс.
6. Все сообщения задания помечены префиксом `[ББМО-01-23]`.

## Задание 5. EventBus с приоритетами, wildcard и метриками

Файл `lab19/task5/event-bus.js`. Класс `EventBus extends EventEmitter`
хранит слушателей в собственном реестре, чтобы сортировать их по приоритету.

```bash
node lab19/task5/event-bus.js                    # вся демонстрация
node lab19/task5/event-bus.js --only priorities  # приоритеты
node lab19/task5/event-bus.js --only wildcard    # onAny
node lab19/task5/event-bus.js --only once        # once-кэш
node lab19/task5/event-bus.js --only errors      # ошибки слушателей
node lab19/task5/event-bus.js --only metrics     # метрики
node lab19/task5/event-bus.js --serve --port 3019 # HTTP-сервер с /metrics
```

Возможности класса:

- `on(event, listener, priority)` и `once(event, listener, priority)` —
  приоритет по умолчанию `0`, чем выше число, тем раньше вызывается слушатель;
- слушатели с одинаковым приоритетом вызываются в порядке добавления;
- `onAny(listener)` — wildcard-подписка, получает имя события и массив
  аргументов;
- `off(event, listener)` и `removeAllListeners(event)` — отписка;
- `emit()` не прерывается ошибкой слушателя: ошибка перехватывается
  `try/catch`, попадает в журнал и в метрики;
- `getMetrics()` возвращает группу, счётчики событий, число ошибок, общее
  количество событий, число слушателей и время последнего вызова.

HTTP-сервер:

| Маршрут | Ответ |
|---|---|
| `GET /` | HTML-страница с номером группы и ссылкой на метрики |
| `GET /health` | `{"status":"ok","group":"ББМО-01-23"}` |
| `GET /metrics` | JSON с метриками `EventBus` |
| остальные | `404` и JSON с описанием ошибки |

Каждый HTTP-запрос эмитит событие `request`, а раз в секунду по данным
модулей `os` и `http` эмитится `system:memory` со свободной памятью,
объёмом, `load average` и числом ядер. Поэтому в `GET /metrics` видно
и HTTP-запросы, и снимки системы.

## Скриншоты

Выполнение команд в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод.

| Файл | Что показывает |
|---|---|
| `screenshots/01-structure.png` | Структура проекта `lab19` |
| `screenshots/02-task1-run.png` | Задание 1: запуск скрипта и заголовок демонстрации |
| `screenshots/03-task1-events.png` | Задание 1: вывод всех событий `greet`, `info`, `bye` |
| `screenshots/04-task1-emit.png` | Задание 1: возвращаемые значения `emit()` |
| `screenshots/05-task2-once.png` | Задание 2: сравнение `on` и `once` (3 вызова против 1) |
| `screenshots/06-task2-count.png` | Задание 2: `listenerCount()` и `listeners()` |
| `screenshots/07-task2-remove.png` | Задание 2: `removeListener()` и `removeAllListeners()` |
| `screenshots/08-task2-order.png` | Задание 2: порядок вызова слушателей |
| `screenshots/09-task3-class.png` | Задание 3: описание класса `DatabaseConnection` |
| `screenshots/10-task3-run.png` | Задание 3: `connect`, `query`, `close` |
| `screenshots/11-task3-error.png` | Задание 3: корректная обработка события `error` |
| `screenshots/12-task3-crash.png` | Задание 3: падение без слушателя `error` |
| `screenshots/13-task4-new.png` | Задание 4: работа события `newListener` |
| `screenshots/14-task4-remove.png` | Задание 4: работа события `removeListener` |
| `screenshots/15-task4-plugins.png` | Задание 4: система плагинов |
| `screenshots/16-task4-leak.png` | Задание 4: рост числа слушателей и очистка |
| `screenshots/17-task4-async.png` | Задание 4: асинхронные слушатели и `setImmediate` |
| `screenshots/18-task5-priorities.png` | Задание 5: приоритеты 10 → 5 → 0 |
| `screenshots/19-task5-wildcard.png` | Задание 5: wildcard-события `onAny` |
| `screenshots/20-task5-once.png` | Задание 5: once-слушатель вызывается один раз |
| `screenshots/21-task5-errors.png` | Задание 5: перехват ошибок слушателей |
| `screenshots/22-task5-metrics.png` | Задание 5: метрики `getMetrics()` |
| `screenshots/23-task5-http.png` | Задание 5: HTTP-запрос `GET /metrics`, JSON-ответ |
| `screenshots/24-task5-os.png` | Задание 5: интеграция с `os` и `http` (рост метрик) |
| `screenshots/25-task5-server.png` | Задание 5: запуск HTTP-сервера и события `system:memory` |
| `screenshots/26-tests.png` | Автотесты: 78 пройдено, 0 провалено |


Все скриншоты получены в реальной консоли PowerShell на Windows 11 и встроены в отчёт.

#### 01. Структура проекта `lab19`

![Структура проекта `lab19`](screenshots/01-structure.png)

#### 02. Задание 1: запуск скрипта и заголовок демонстрации

![Задание 1: запуск скрипта и заголовок демонстрации](screenshots/02-task1-run.png)

#### 03. Задание 1: вывод всех событий `greet`, `info`, `bye`

![Задание 1: вывод всех событий `greet`, `info`, `bye`](screenshots/03-task1-events.png)

#### 04. Задание 1: возвращаемые значения `emit()`

![Задание 1: возвращаемые значения `emit()`](screenshots/04-task1-emit.png)

#### 05. Задание 2: сравнение `on` и `once` (3 вызова против 1)

![Задание 2: сравнение `on` и `once` (3 вызова против 1)](screenshots/05-task2-once.png)

#### 06. Задание 2: `listenerCount()` и `listeners()`

![Задание 2: `listenerCount()` и `listeners()`](screenshots/06-task2-count.png)

#### 07. Задание 2: `removeListener()` и `removeAllListeners()`

![Задание 2: `removeListener()` и `removeAllListeners()`](screenshots/07-task2-remove.png)

#### 08. Задание 2: порядок вызова слушателей

![Задание 2: порядок вызова слушателей](screenshots/08-task2-order.png)

#### 09. Задание 3: описание класса `DatabaseConnection`

![Задание 3: описание класса `DatabaseConnection`](screenshots/09-task3-class.png)

#### 10. Задание 3: `connect`, `query`, `close`

![Задание 3: `connect`, `query`, `close`](screenshots/10-task3-run.png)

#### 11. Задание 3: корректная обработка события `error`

![Задание 3: корректная обработка события `error`](screenshots/11-task3-error.png)

#### 12. Задание 3: падение без слушателя `error`

![Задание 3: падение без слушателя `error`](screenshots/12-task3-crash.png)

#### 13. Задание 4: работа события `newListener`

![Задание 4: работа события `newListener`](screenshots/13-task4-new.png)

#### 14. Задание 4: работа события `removeListener`

![Задание 4: работа события `removeListener`](screenshots/14-task4-remove.png)

#### 15. Задание 4: система плагинов

![Задание 4: система плагинов](screenshots/15-task4-plugins.png)

#### 16. Задание 4: рост числа слушателей и очистка

![Задание 4: рост числа слушателей и очистка](screenshots/16-task4-leak.png)

#### 17. Задание 4: асинхронные слушатели и `setImmediate`

![Задание 4: асинхронные слушатели и `setImmediate`](screenshots/17-task4-async.png)

#### 18. Задание 5: приоритеты 10 → 5 → 0

![Задание 5: приоритеты 10 → 5 → 0](screenshots/18-task5-priorities.png)

#### 19. Задание 5: wildcard-события `onAny`

![Задание 5: wildcard-события `onAny`](screenshots/19-task5-wildcard.png)

#### 20. Задание 5: once-слушатель вызывается один раз

![Задание 5: once-слушатель вызывается один раз](screenshots/20-task5-once.png)

#### 21. Задание 5: перехват ошибок слушателей

![Задание 5: перехват ошибок слушателей](screenshots/21-task5-errors.png)

#### 22. Задание 5: метрики `getMetrics()`

![Задание 5: метрики `getMetrics()`](screenshots/22-task5-metrics.png)

#### 23. Задание 5: HTTP-запрос `GET /metrics`, JSON-ответ

![Задание 5: HTTP-запрос `GET /metrics`, JSON-ответ](screenshots/23-task5-http.png)

#### 24. Задание 5: интеграция с `os` и `http` (рост метрик)

![Задание 5: интеграция с `os` и `http` (рост метрик)](screenshots/24-task5-os.png)

#### 25. Задание 5: запуск HTTP-сервера и события `system:memory`

![Задание 5: запуск HTTP-сервера и события `system:memory`](screenshots/25-task5-server.png)

#### 26. Автотесты: 78 пройдено, 0 провалено

![Автотесты: 78 пройдено, 0 провалено](screenshots/26-tests.png)

<!-- screenshots-gallery -->

## Тестирование

```bash
npm run lab19:test
```

Проверяются форматирование времени и склонения, вывод всех заданий,
`emit()` со слушателями и без, разница `on`/`once`, управление подписками,
порядок вызова, класс `DatabaseConnection`, падение без слушателя `error`,
`newListener`/`removeListener`, система плагинов, утечка слушателей,
асинхронные подписки, приоритеты, wildcard, once-кэш, обработка ошибок,
метрики и HTTP-маршруты `/`, `/health`, `/metrics`, `404`.

## Итоговые проверки

| Проверка | Команда |
|---|---|
| EventEmitter и `emit()` | `node lab19/task1/events-basic.js` |
| `on` против `once` | `node lab19/task2/events-once.js --only once` |
| Управление подписками | `node lab19/task2/events-once.js --only remove` |
| Класс `DatabaseConnection` | `node lab19/task3/events-class.js --only class` |
| Сценарий работы с БД | `node lab19/task3/events-class.js --only run` |
| Падение без слушателя `error` | `node lab19/task3/events-class.js --crash` |
| `newListener` | `node lab19/task4/events-advanced.js --only new` |
| Система плагинов | `node lab19/task4/events-advanced.js --only plugins` |
| Асинхронные слушатели | `node lab19/task4/events-advanced.js --only async` |
| Приоритеты | `node lab19/task5/event-bus.js --only priorities` |
| Метрики | `node lab19/task5/event-bus.js --only metrics` |
| HTTP-сервер | `node lab19/task5/event-bus.js --serve --port 3019` |
| Тесты | `npm run lab19:test` |

## Примечания

- В методичке используется учебная группа `ББМО-01-23`; она выводится
  в заголовках и сообщениях, а номер группы студента — `478`.
- Порт HTTP-сервера по умолчанию — `3019`, его можно изменить флагом
  `--port`. Порт выбран, чтобы не пересекаться с серверами ЛР15 и ЛР16.
- Значения в скриншотах получены на реальной машине с Windows 11;
  счётчики `request` и `system:memory` зависят от времени работы сервера.
- Внешние пакеты не используются, поэтому `npm install` нужен только для
  зависимостей предыдущих лабораторных работ.
