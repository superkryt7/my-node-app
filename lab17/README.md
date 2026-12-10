# Лабораторная работа №17. Исследование методов создания CLI-приложений

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Учебная группа:** ББМО-01-23
**Вариант:** 18

## Цель работы

Сформировать умение анализировать методы создания CLI-приложений: от простого разбора
`process.argv` до полноценной архитектуры с паттерном «Команда», обработкой ошибок,
тестами и упаковкой в автономный бинарник.

## Структура

```
lab17/
├── task1/my-cli.js              # задание 1: позиционные аргументы, жизненный цикл
├── task2/cli.js                 # задание 2: опции и флаги (commander)
├── task3/cli.js                 # задание 3: интерактивный режим (inquirer)
├── task4/cli.js                 # задание 4: цвета, спиннеры, прогресс-бары
├── task5/                       # задание 5: полноценное CLI-приложение
│   ├── bin/my-cli.js            # точка входа с shebang и обработчиками ошибок
│   ├── cli.js                   # «тонкий» слой commander
│   ├── commands/                # init, build, test, deploy, crash
│   ├── services/                # бизнес-логика без ввода-вывода
│   ├── utils/                   # вывод, ошибки, логгер
│   ├── scripts/build-binary.js  # сборка автономного бинарника
│   └── tests/                   # юнит- и интеграционные тесты
└── tests/                       # тесты заданий 1–4
```

## Установка

```bash
npm install
```

Используются библиотеки: `commander`, `inquirer@8`, `chalk@4`, `ora@5`, `cli-progress`.
Версии `inquirer`, `chalk` и `ora` зафиксированы на CJS-ветках, совместимых с `require`.

## Задание 1. Простое CLI с аргументами командной строки

Файл `lab17/task1/my-cli.js`. Приложение явно реализует жизненный цикл
`initialize() → execute() → finalize()` и возвращает код 0 при успехе и 1 при ошибке.

```bash
node lab17/task1/my-cli.js                          # справка
node lab17/task1/my-cli.js greet "Иван"             # приветствие, код 0
node lab17/task1/my-cli.js info                     # сведения о группе
node lab17/task1/my-cli.js unknown                  # ошибка, код 1
```

Проверка кода возврата:

```bash
node lab17/task1/my-cli.js unknown
echo $LASTEXITCODE        # PowerShell
```

## Задание 2. Опции и флаги (commander)

Файл `lab17/task2/cli.js`. Реализованы подкоманды `generate` и `convert`, короткие
и длинные опции, булевы флаги, значения по умолчанию и автоматическая справка.

```bash
node lab17/task2/cli.js --help
node lab17/task2/cli.js generate --help
node lab17/task2/cli.js generate --type pdf --output report.pdf --verbose
node lab17/task2/cli.js generate --type html --dry-run
node lab17/task2/cli.js generate --type unknown          # код 1
node lab17/task2/cli.js convert -i data.csv -o data.json --format json
node lab17/task2/cli.js --version
```

Поддерживаемые типы отчётов: `html`, `pdf`, `json`, `csv`. PDF собирается как
корректный минимальный PDF-документ. `--force` перезаписывает существующий файл,
`--dry-run` только показывает план действий.

## Задание 3. Интерактивный режим (inquirer)

Файл `lab17/task3/cli.js`. Используются все типы вопросов: `input`, `list`,
`checkbox`, `confirm`, `password`.

```bash
node lab17/task3/cli.js init
```

Интерактивность автоматически отключается, если:

- передан `--no-interactive`;
- все данные переданы через флаги;
- stdin не является TTY (данные приходят из конвейера).

```bash
# полностью неинтерактивный запуск
node lab17/task3/cli.js init --name my-project --type cli --typescript --prettier --git

# ошибка: не хватает обязательных данных
node lab17/task3/cli.js init --no-interactive

# данные из stdin: первая строка — имя, вторая — тип
echo "my-project" | node lab17/task3/cli.js init --no-interactive
```

Создаётся каталог проекта с `package.json`, `README.md`, `src/`, `tests/`,
`.gitignore` и файлами выбранных опций (TypeScript, ESLint, Prettier, Jest).

## Задание 4. Форматированный вывод (chalk, ora, cli-progress)

Файл `lab17/task4/cli.js`.

```bash
node lab17/task4/cli.js process --files a.txt b.txt c.txt
node lab17/task4/cli.js process --files *.txt
node lab17/task4/cli.js process --files a.txt missing.txt
node lab17/task4/cli.js process --files a.txt > result.json
```

Правила:

- данные (JSON) — только в `stdout`;
- логи, предупреждения и ошибки — в `stderr`;
- спиннер `ora` и прогресс-бар `cli-progress` отображаются только в TTY;
- принцип «Silence is Golden»: при успехе и перенаправлении `stdout` в файл
  программа не печатает лишнего;
- при отсутствии файла возвращается код 1, а предупреждение уходит в `stderr`.

## Задание 5. Полноценное CLI-приложение

Точка входа: `lab17/task5/bin/my-cli.js`.

```bash
node lab17/task5/bin/my-cli.js --help
node lab17/task5/bin/my-cli.js init --name my-app --type cli --git
node lab17/task5/bin/my-cli.js build --config config.json
node lab17/task5/bin/my-cli.js build --dry-run
node lab17/task5/bin/my-cli.js test
node lab17/task5/bin/my-cli.js deploy --env production --force
```

### Архитектура

- `bin/` — точка входа с shebang `#! /usr/bin/env node` и глобальными обработчиками;
- `commands/` — по одному файлу на подкоманду, только маппинг флагов;
- `services/` — бизнес-логика, изолированная от ввода-вывода;
- `utils/` — форматирование вывода, ошибки, логгер;
- `commander` — «тонкий» слой, не содержащий бизнес-логики.

### Обработка ошибок

- `process.on('uncaughtException')` и `process.on('unhandledRejection')`
  перехватывают непредвиденные ошибки;
- в `stderr` выводятся понятные сообщения вместо стектрейсов;
- код возврата 1 при ошибке;
- `NODE_ENV=production` — краткие сообщения, `NODE_ENV=development` — подробные трейсы.

```bash
node lab17/task5/bin/my-cli.js build                     # ошибка: нет config.json
node lab17/task5/bin/my-cli.js crash                     # демонстрация uncaughtException
node lab17/task5/bin/my-cli.js crash --rejection         # демонстрация unhandledRejection
```

На Windows переменная окружения задаётся перед запуском в той же строке PowerShell:

```powershell
$env:NODE_ENV='development'; node lab17/task5/bin/my-cli.js crash
$env:NODE_ENV='production';  node lab17/task5/bin/my-cli.js crash
```

### Упаковка и распространение

В корневом `package.json` объявлена секция `bin`:

```json
"bin": { "my-cli": "lab17/task5/bin/my-cli.js" }
```

Локальная установка для проверки:

```bash
npm link
my-cli --version
```

Сборка автономного бинарника (без установленного Node.js):

```bash
node lab17/task5/scripts/build-binary.js
# либо вручную:
npx @yao-pkg/pkg lab17/task5/bin/my-cli.js --target node20-win-x64 --output my-cli.exe
```

### Тестирование

Юнит-тесты проверяют сервисы независимо от ввода-вывода, интеграционные — запускают
CLI через `child_process.spawnSync` и проверяют `--help`, `--version`, коды возврата
и обработку ошибок.

```bash
npm run lab17:test
```

## Скриншоты

Выполнение команд в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод CLI.

| Файл | Что показывает |
|---|---|
| `screenshots/01-task1-help.png` | Задание 1: справка при запуске без аргументов |
| `screenshots/02-task1-run.png` | Задание 1: команды `greet` и `info` |
| `screenshots/03-task1-exit-codes.png` | Задание 1: код возврата 0 при успехе и 1 при ошибке |
| `screenshots/04-task2-help.png` | Задание 2: автосправка `commander` для программы и команды `generate` |
| `screenshots/05-task2-generate.png` | Задание 2: генерация PDF, режим `--dry-run` и проверка заголовка `%PDF-1.4` |
| `screenshots/06-task2-errors.png` | Задание 2: неверный `--type`, код 1, `--version` |
| `screenshots/07-task3-interactive.png` | Задание 3: интерактивный диалог `inquirer` (input, list, checkbox, confirm, password) |
| `screenshots/08-task3-flags.png` | Задание 3: неинтерактивный запуск через флаги и созданные файлы проекта |
| `screenshots/09-task3-stdin.png` | Задание 3: данные из конвейера автоматически отключают интерактивность |
| `screenshots/10-task4-process.png` | Задание 4: цвета, спиннер, предупреждения в `stderr` и JSON в `stdout` |
| `screenshots/11-task4-streams.png` | Задание 4: перенаправление `stdout` в файл (Silence is Golden) и `--output` |
| `screenshots/12-task5-help.png` | Задание 5: справка и версия полноценного CLI |
| `screenshots/13-task5-build.png` | Задание 5: `init`, `build` по конфигурации и `--dry-run` |
| `screenshots/14-task5-errors.png` | Задание 5: ошибка без конфигурации, краткий вывод в `production` и стектрейс в `development` |
| `screenshots/15-task5-deploy.png` | Задание 5: интерактивное подтверждение развёртывания и `--force` |
| `screenshots/16-tests.png` | Автотесты: 50 пройдено, 0 провалено |


Все скриншоты получены в реальной консоли PowerShell на Windows 11 и встроены в отчёт.

#### 01. Задание 1: справка при запуске без аргументов

![Задание 1: справка при запуске без аргументов](screenshots/01-task1-help.png)

#### 02. Задание 1: команды `greet` и `info`

![Задание 1: команды `greet` и `info`](screenshots/02-task1-run.png)

#### 03. Задание 1: код возврата 0 при успехе и 1 при ошибке

![Задание 1: код возврата 0 при успехе и 1 при ошибке](screenshots/03-task1-exit-codes.png)

#### 04. Задание 2: автосправка `commander` для программы и команды `generate`

![Задание 2: автосправка `commander` для программы и команды `generate`](screenshots/04-task2-help.png)

#### 05. Задание 2: генерация PDF, режим `--dry-run` и проверка заголовка `%PDF-1.4`

![Задание 2: генерация PDF, режим `--dry-run` и проверка заголовка `%PDF-1.4`](screenshots/05-task2-generate.png)

#### 06. Задание 2: неверный `--type`, код 1, `--version`

![Задание 2: неверный `--type`, код 1, `--version`](screenshots/06-task2-errors.png)

#### 07. Задание 3: интерактивный диалог `inquirer` (input, list, checkbox, confirm, password)

![Задание 3: интерактивный диалог `inquirer` (input, list, checkbox, confirm, password)](screenshots/07-task3-interactive.png)

#### 08. Задание 3: неинтерактивный запуск через флаги и созданные файлы проекта

![Задание 3: неинтерактивный запуск через флаги и созданные файлы проекта](screenshots/08-task3-flags.png)

#### 09. Задание 3: данные из конвейера автоматически отключают интерактивность

![Задание 3: данные из конвейера автоматически отключают интерактивность](screenshots/09-task3-stdin.png)

#### 10. Задание 4: цвета, спиннер, предупреждения в `stderr` и JSON в `stdout`

![Задание 4: цвета, спиннер, предупреждения в `stderr` и JSON в `stdout`](screenshots/10-task4-process.png)

#### 11. Задание 4: перенаправление `stdout` в файл (Silence is Golden) и `--output`

![Задание 4: перенаправление `stdout` в файл (Silence is Golden) и `--output`](screenshots/11-task4-streams.png)

#### 12. Задание 5: справка и версия полноценного CLI

![Задание 5: справка и версия полноценного CLI](screenshots/12-task5-help.png)

#### 13. Задание 5: `init`, `build` по конфигурации и `--dry-run`

![Задание 5: `init`, `build` по конфигурации и `--dry-run`](screenshots/13-task5-build.png)

#### 14. Задание 5: ошибка без конфигурации, краткий вывод в `production` и стектрейс в `development`

![Задание 5: ошибка без конфигурации, краткий вывод в `production` и стектрейс в `development`](screenshots/14-task5-errors.png)

#### 15. Задание 5: интерактивное подтверждение развёртывания и `--force`

![Задание 5: интерактивное подтверждение развёртывания и `--force`](screenshots/15-task5-deploy.png)

#### 16. Автотесты: 50 пройдено, 0 провалено

![Автотесты: 50 пройдено, 0 провалено](screenshots/16-tests.png)

<!-- screenshots-gallery -->

## Итоговые проверки

| Проверка | Команда |
|---|---|
| Справка без аргументов | `node lab17/task1/my-cli.js` |
| Успешная команда | `node lab17/task1/my-cli.js greet "Иван"` |
| Неизвестная команда (код 1) | `node lab17/task1/my-cli.js unknown` |
| Автосправка commander | `node lab17/task2/cli.js generate --help` |
| Интерактивный режим | `node lab17/task3/cli.js init` |
| Неинтерактивный режим | `node lab17/task3/cli.js init --name demo --type cli` |
| Ошибка неинтерактивного режима | `node lab17/task3/cli.js init --no-interactive` |
| Прогресс-бар и цвета | `node lab17/task4/cli.js process --files *.js` |
| Разделение потоков | `node lab17/task4/cli.js process --files a.txt > result.json` |
| Обработка ошибок | `node lab17/task5/bin/my-cli.js crash` |
| NODE_ENV=development/production | `node lab17/task5/bin/my-cli.js build` |
| Тесты | `npm run lab17:test` |

## Примечания

- В примерах PDF группа `ББМО-01-23`; в работе используется группа **478**.
- Все скриншоты для отчёта получаются запуском команд из таблицы выше.
- Каталог `lab17/task3` при интерактивном запуске требует настоящего терминала (TTY).
