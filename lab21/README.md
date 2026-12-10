# Лабораторная работа №21. Исследование потоков в Node.js

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Учебная группа:** ББМО-01-23
**Вариант:** 18

## Цель работы

Изучить механизм потоков Node.js: Readable, Writable, Duplex и Transform,
режимы flowing и paused, управление backpressure через `highWaterMark` и
событие `drain`, соединение потоков методами `pipe()` и `pipeline()`,
объектный режим (`objectMode`) и асинхронные итераторы. Закрепить материал
полным конвейером обработки данных с записью в CSV, контролем прогресса,
журналом ошибок и отменой по таймауту.

## Структура

```
lab21/
├── lib/common.js               # группа, время, размеры, прогресс-бар, CSV, ГПСЧ
├── task1/stream-readable.js    # задание 1: Readable и события data/end/error
├── task2/stream-writable.js    # задание 2: Writable, highWaterMark, drain/finish
├── task3/stream-pipe.js        # задание 3: pipe() и pipeline(), утечки, цепочка
├── task4/stream-transform.js   # задание 4: Transform, objectMode, async iterator
├── task5/stream-pipeline.js    # задание 5: полный конвейер, CSV, backpressure
├── tests/                      # автотесты (node:test, 56 проверок)
└── screenshots/                # скриншоты выполнения
```

Внешние зависимости не требуются — используются только встроенные модули
`stream`, `fs`, `path` и `events`, а также стандартная библиотека Node.js.

## Задание 1. Readable-поток и чтение данных

Файл `lab21/task1/stream-readable.js`. Поток создаётся через
`new stream.Readable({ read() })` и генерирует четыре чанка по одному:
группа, студент, номер работы и тема. Чтение выполняется по событию `data`,
окончание фиксируется событием `end`, ошибки — событием `error`.

```bash
node lab21/task1/stream-readable.js
npm run lab21:task1
```

```
=== Демонстрация Readable-потока ===
[CHUNK 1] Группа: ББМО-01-23
[CHUNK 2] Студент: Супринович Владислав Вадимович
[CHUNK 3] Лабораторная работа: №21
[CHUNK 4] Тема: Потоки в Node.js
[END] Поток завершён
Всего получено чанков: 4
Общий размер данных: 179 B
```

Дополнительно показаны режим паузы с ручным вызовом `read()`, произвольный
набор чанков и событие `error` при `stream.destroy(error)`.

## Задание 2. Writable-поток и backpressure

Файл `lab21/task2/stream-writable.js`. Класс `PrefixedWritable` принимает
чанки, выводит их с префиксом `[WRITE]` и имитирует задержку обработки.
При `highWaterMark = 16` байт метод `write()` возвращает `false` — буфер
переполнен, поэтому запись приостанавливается до события `drain`.
Завершение фиксируется событием `finish`.

```bash
node lab21/task2/stream-writable.js
npm run lab21:task2
```

```
=== Демонстрация Writable-потока ===
[WRITE] Группа: ББМО-01-23
write() вернул: false ← буфер переполнен!
[DRAIN] Буфер освобождён, продолжаем запись
...
[FINISH] Все данные записаны
Всего записано: 4 чанка
```

| Событие / метод | Назначение |
|---|---|
| `write(chunk)` | записать чанк, `false` — пора ждать `drain` |
| `drain` | буфер освободился, можно продолжать запись |
| `end()` | завершить поток |
| `finish` | все данные записаны |
| `writableFinished` | поток действительно завершён |

## Задание 3. Соединение потоков: pipe() и pipeline()

Файл `lab21/task3/stream-pipe.js`. Сравниваются два способа соединения:

- `pipe()` передаёт данные, но **не управляет ошибками** — при ошибке
  источника целевой поток остаётся открытым, что приводит к утечке;
- `pipeline()` автоматически закрывает все потоки и пробрасывает ошибку
  в callback, поэтому утечек нет.

```bash
node lab21/task3/stream-pipe.js
npm run lab21:task3
```

```
=== Демонстрация pipe() ===
Чтение: input.txt
Запись: output-pipe.txt
✔ Копирование завершено
Размер: 1024 байт
=== Демонстрация pipe() с ошибкой ===
Чтение: missing.txt
✖ Ошибка: ENOENT: no such file or directory
⚠ Внимание: pipe() не закрыл целевой поток!
⚠ Возможна утечка памяти.
=== Демонстрация pipeline() ===
...
✔ Все потоки автоматически закрыты
✔ Утечек нет
=== Цепочка потоков ===
input.txt → uppercase → reverse → output-chain.txt
✔ Содержимое совпадает: pipe=да, pipeline=да
```

Цепочка `Readable → UpperCaseTransform → ReverseTransform → Writable`
демонстрирует последовательную обработку данных без ручного чтения.

## Задание 4. Transform-потоки, objectMode и async iterator

Файл `lab21/task4/stream-transform.js`. Реализованы три Transform-потока:

| Класс | Назначение |
|---|---|
| `UpperCaseTransform` | верхний регистр и префикс группы |
| `JsonParserTransform` | разбор JSON-строки в объект (`readableObjectMode`) |
| `FilterTransform` | фильтрация объектов по предикату (`objectMode`) |

```bash
node lab21/task4/stream-transform.js
npm run lab21:task4
```

```
=== Демонстрация Transform-потока ===
Вход: "группа ббмо-01-23"
Выход: "[ББМО-01-23] ГРУППА ББМО-01-23"
=== Демонстрация Object Mode ===
[OBJECT] { id: 1, name: "Иван", group: "ББМО-01-23" }
...
После фильтрации (только ББМО-01-23):
[OBJECT] { id: 1, name: "Иван", group: "ББМО-01-23" }
[OBJECT] { id: 3, name: "Петр", group: "ББМО-01-23" }
=== Демонстрация async iterator ===
[ASYNC] Получен чанк 1: "Данные 1"
...
```

Объектный режим позволяет передавать между потоками не строки и буферы,
а готовые объекты. Асинхронный итератор `for await (const chunk of stream)`
даёт императивный способ чтения как альтернативу `pipe()`.

## Задание 5. Полный конвейер обработки данных

Файл `lab21/task5/stream-pipeline.js`. Конвейер обрабатывает 10 000 студентов:

```
Readable (10000 записей)
  → ProgressTransform   (прогресс-бар 40/80/100 %)
  → ValidateTransform   (проверка полей, errors.log)
  → EnrichTransform     (поле averageGrade)
  → GradeFilterTransform(оценка > 3)
  → FormatTransform     (строка CSV)
  → CsvWritable         (students.csv, backpressure)
```

```bash
node lab21/task5/stream-pipeline.js
npm run lab21:task5
```

```
=== Конвейер обработки данных (группа ББМО-01-23) ===
Источник: 10000 студентов
Фильтр: оценка > 3
[PROGRESS] ████████░░░░░░░░░░░░ 40% | 4000/10000 | 76923 записей/сек
...
=== Результаты ===
Всего сгенерировано: 10000
Прошло валидацию: 9983
Обогащено: 9983
Отфильтровано: 2121 (оценка <= 3)
Записано в CSV: 7862
Ошибок: 17
Время выполнения: 98 мс
Средняя скорость: 80224 записей/сек
Файл: students.csv (432.6 KB)
```

Что демонстрирует конвейер:

- **валидация** — каждый 777-й студент приходит без имени, каждый 1999-й —
  с некорректной оценкой; такие записи отбрасываются и попадают в
  `errors.log` с временем и группой;
- **обогащение** — вычисляемое поле `averageGrade`;
- **фильтрация** — остаются только оценки выше `3`;
- **CSV** — заголовок `id,name,group,course,grade,averageGrade`, экранирование
  запятых и кавычек;
- **прогресс** — текстовый прогресс-бар на рубежах 40 %, 80 %, 100 %;
- **backpressure** — медленный `Writable` с `highWaterMark = 512` даёт
  переполнения буфера и события `drain`;
- **таймаут** — `AbortController`-подобная отмена через `stream.destroy(error)`
  по истечении 10 секунд (в демонстрации — короткий таймаут), все потоки
  корректно закрываются;
- **async iterator** — те же данные обрабатываются через `for await`,
  результат совпадает с конвейером (7862 записи).

## Скриншоты

Выполнение команд в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод.

| Файл | Что показывает |
|---|---|
| `screenshots/01-structure.png` | Структура проекта `lab21` |
| `screenshots/02-versions.png` | Версии Node.js и npm |
| `screenshots/03-task1-run.png` | Задание 1: чтение Readable в режиме flowing |
| `screenshots/04-task1-custom.png` | Задание 1: произвольный набор чанков |
| `screenshots/05-task1-paused.png` | Задание 1: режим паузы и `read()` |
| `screenshots/06-task1-error.png` | Задание 1: обработка события `error` |
| `screenshots/07-task2-run.png` | Задание 2: запись и backpressure |
| `screenshots/08-task2-highwater.png` | Задание 2: `write()` при малом `highWaterMark` |
| `screenshots/09-task2-finish.png` | Задание 2: события `finish` и `writableFinished` |
| `screenshots/10-task3-run.png` | Задание 3: `pipe()`, `pipeline()` и утечки |
| `screenshots/11-task3-files.png` | Задание 3: созданные файлы и размеры |
| `screenshots/12-task3-chain.png` | Задание 3: результат `uppercase → reverse` |
| `screenshots/13-task4-run.png` | Задание 4: Transform-потоки и `objectMode` |
| `screenshots/14-task4-objects.png` | Задание 4: фильтрация объектов по группе |
| `screenshots/15-task4-async.png` | Задание 4: чтение через async iterator |
| `screenshots/16-task5-run.png` | Задание 5: полный конвейер обработки |
| `screenshots/17-task5-csv.png` | Задание 5: первые строки `students.csv` |
| `screenshots/18-task5-stats.png` | Задание 5: размер и число строк CSV |
| `screenshots/19-task5-errors.png` | Задание 5: журнал ошибок валидации |
| `screenshots/20-task5-invalid.png` | Задание 5: проверка некорректных записей |
| `screenshots/21-task5-backpressure.png` | Задание 5: backpressure на медленном `Writable` |
| `screenshots/22-task5-timeout.png` | Задание 5: отмена конвейера по таймауту |
| `screenshots/23-task5-async.png` | Задание 5: сравнение с async iterator |
| `screenshots/24-tests.png` | Автотесты: 56 пройдено, 0 провалено |

Все скриншоты получены в реальной консоли PowerShell на Windows 11 и встроены в отчёт.

#### 01. Структура проекта `lab21`

![Структура проекта `lab21`](screenshots/01-structure.png)

#### 02. Версии Node.js и npm

![Версии Node.js и npm](screenshots/02-versions.png)

#### 03. Задание 1: чтение Readable в режиме flowing

![Задание 1: чтение Readable в режиме flowing](screenshots/03-task1-run.png)

#### 04. Задание 1: произвольный набор чанков

![Задание 1: произвольный набор чанков](screenshots/04-task1-custom.png)

#### 05. Задание 1: режим паузы и `read()`

![Задание 1: режим паузы и read()](screenshots/05-task1-paused.png)

#### 06. Задание 1: обработка события `error`

![Задание 1: обработка события error](screenshots/06-task1-error.png)

#### 07. Задание 2: запись и backpressure

![Задание 2: запись и backpressure](screenshots/07-task2-run.png)

#### 08. Задание 2: `write()` при малом `highWaterMark`

![Задание 2: write() при малом highWaterMark](screenshots/08-task2-highwater.png)

#### 09. Задание 2: события `finish` и `writableFinished`

![Задание 2: события finish и writableFinished](screenshots/09-task2-finish.png)

#### 10. Задание 3: `pipe()`, `pipeline()` и утечки

![Задание 3: pipe(), pipeline() и утечки](screenshots/10-task3-run.png)

#### 11. Задание 3: созданные файлы и размеры

![Задание 3: созданные файлы и размеры](screenshots/11-task3-files.png)

#### 12. Задание 3: результат `uppercase → reverse`

![Задание 3: результат uppercase → reverse](screenshots/12-task3-chain.png)

#### 13. Задание 4: Transform-потоки и `objectMode`

![Задание 4: Transform-потоки и objectMode](screenshots/13-task4-run.png)

#### 14. Задание 4: фильтрация объектов по группе

![Задание 4: фильтрация объектов по группе](screenshots/14-task4-objects.png)

#### 15. Задание 4: чтение через async iterator

![Задание 4: чтение через async iterator](screenshots/15-task4-async.png)

#### 16. Задание 5: полный конвейер обработки

![Задание 5: полный конвейер обработки](screenshots/16-task5-run.png)

#### 17. Задание 5: первые строки `students.csv`

![Задание 5: первые строки students.csv](screenshots/17-task5-csv.png)

#### 18. Задание 5: размер и число строк CSV

![Задание 5: размер и число строк CSV](screenshots/18-task5-stats.png)

#### 19. Задание 5: журнал ошибок валидации

![Задание 5: журнал ошибок валидации](screenshots/19-task5-errors.png)

#### 20. Задание 5: проверка некорректных записей

![Задание 5: проверка некорректных записей](screenshots/20-task5-invalid.png)

#### 21. Задание 5: backpressure на медленном `Writable`

![Задание 5: backpressure на медленном Writable](screenshots/21-task5-backpressure.png)

#### 22. Задание 5: отмена конвейера по таймауту

![Задание 5: отмена конвейера по таймауту](screenshots/22-task5-timeout.png)

#### 23. Задание 5: сравнение с async iterator

![Задание 5: сравнение с async iterator](screenshots/23-task5-async.png)

#### 24. Автотесты: 56 пройдено, 0 провалено

![Автотесты: 56 пройдено, 0 провалено](screenshots/24-tests.png)

<!-- screenshots-gallery -->

## Тестирование

```bash
npm run lab21:test
```

Результат: **56 тестов, 56 пройдено, 0 провалено**.

Проверяются:

- общие функции: время, склонения, размеры, прогресс-бар, экранирование CSV,
  детерминированный генератор, разбор аргументов;
- задание 1: четыре чанка, порядок `data → end`, размер в байтах, `error`;
- задание 2: запись, `onChunk`, `write() === false`, `drain`, `finish`;
- задание 3: копирование `pipe()` и `pipeline()`, поведение при ошибке,
  закрытие потоков, цепочка преобразований;
- задание 4: `UpperCase`, `JsonParser`, `Filter`, `objectMode`,
  `formatObject`, async iterator, цепочка Transform;
- задание 5: валидация, генератор 10 000 записей, все Transform-потоки,
  CSV-файл и заголовок, фильтрация оценок, журнал ошибок, backpressure,
  отмена по таймауту, совпадение результата с async iterator.

## Итоговые проверки

| Проверка | Команда |
|---|---|
| Задание 1 | `node lab21/task1/stream-readable.js` |
| Задание 2 | `node lab21/task2/stream-writable.js` |
| Задание 3 | `node lab21/task3/stream-pipe.js` |
| Задание 4 | `node lab21/task4/stream-transform.js` |
| Задание 5 | `node lab21/task5/stream-pipeline.js` |
| Тесты | `npm run lab21:test` |

## Примечания

- `lab21/task3/data/`, `lab21/task5/*.csv` и `lab21/task5/*.log` создаются
  при запуске и исключены из репозитория через `.gitignore`.
- Генератор данных детерминирован (seed = `478`), поэтому количество
  записей и ошибок в CSV не зависит от запуска; скорость и время выполнения
  зависят от машины.
- В демонстрации таймаута используется короткая задержка, чтобы отмена
  была видна в консоли; в основном конвейере таймаут равен 10 секундам.
- Внешние пакеты не используются, поэтому `npm install` нужен только для
  зависимостей предыдущих лабораторных работ.
