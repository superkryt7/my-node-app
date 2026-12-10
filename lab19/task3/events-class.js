#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №19, задание 3 (продвинутый уровень).
 * Наследование от EventEmitter: класс DatabaseConnection.
 *
 * Запуск:
 *   node lab19/task3/events-class.js              # обычный сценарий
 *   node lab19/task3/events-class.js --only class
 *   node lab19/task3/events-class.js --only run
 *   node lab19/task3/events-class.js --only error
 *   node lab19/task3/events-class.js --crash      # падение без слушателя error
 */

const { EventEmitter } = require('events');
const { GROUP, section } = require('../lib/common');

const USAGE = `Использование: node lab19/task3/events-class.js [--only all|class|run|error] [--crash]

  --only <раздел>   class — описание класса, run — connect/query/close,
                    error — обработка ошибки, all — всё подряд
  --crash           эмитировать error без слушателя (демонстрация падения)`;

const SECTIONS = ['all', 'class', 'run', 'error'];

const METHOD_SIGNATURES = {
  connect: 'connect()',
  query: 'query(sql)',
  close: 'close()',
  error: 'error(message)',
};

const EVENTS = ['connect', 'query', 'close', 'error'];

function parseArgs(argv) {
  const options = { section: 'all', crash: false, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--crash') options.crash = true;
    else if (arg === '--only') {
      const value = argv[i + 1] || '';
      if (!SECTIONS.includes(value)) {
        return { ...options, error: `неизвестный раздел: ${value}` };
      }
      options.section = value;
      i += 1;
    } else {
      return { ...options, error: `неизвестный аргумент: ${arg}` };
    }
  }

  return options;
}

/** Учебная заглушка вместо настоящей базы данных. */
function executeDemoQuery(sql) {
  const normalized = String(sql).trim().toUpperCase();
  if (normalized.startsWith('SELECT')) return '50 записей';
  if (normalized.startsWith('INSERT')) return '1 запись добавлена';
  if (normalized.startsWith('UPDATE')) return '1 запись обновлена';
  if (normalized.startsWith('DELETE')) return '1 запись удалена';
  return '0 записей';
}

/** Соединение с базой данных, которое сообщает о своей работе событиями. */
class DatabaseConnection extends EventEmitter {
  constructor(options = {}) {
    super();
    this.database = options.database || 'students';
    this.connected = false;
    this.queryCount = 0;
  }

  connect() {
    this.connected = true;
    this.emit('connect', { database: this.database });
    return this;
  }

  query(sql) {
    if (!this.connected) {
      throw new Error('Нет соединения с базой данных: сначала вызовите connect()');
    }
    const result = executeDemoQuery(sql);
    this.queryCount += 1;
    this.emit('query', { sql, result });
    return result;
  }

  close() {
    this.connected = false;
    this.emit('close', { database: this.database, queries: this.queryCount });
    return this;
  }

  /** Эмитирует событие error. Без слушателя Node.js выбросит исключение. */
  error(message) {
    this.emit('error', new Error(message));
    return this;
  }
}

/** Описание класса: от чего наследуется, какие методы и события есть. */
function describeClass() {
  const methods = Object.getOwnPropertyNames(DatabaseConnection.prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => METHOD_SIGNATURES[name] || `${name}()`);

  return [
    `Класс: ${DatabaseConnection.name}`,
    `Наследуется от: ${Object.getPrototypeOf(DatabaseConnection).name}`,
    `Методы: ${methods.join(', ')}`,
    `События: ${EVENTS.join(', ')}`,
    'Экземпляр является EventEmitter: ' +
      String(new DatabaseConnection() instanceof EventEmitter),
  ];
}

/** Последовательность connect → query → query → close с логированием событий. */
function runScenario() {
  const log = [];
  const connection = new DatabaseConnection({ database: 'students' });

  connection.on('connect', () => {
    log.push('[EVENT] Соединение установлено');
  });
  connection.on('query', ({ result }) => {
    log.push(`[EVENT] Результат: ${result}`);
  });
  connection.on('close', ({ queries }) => {
    log.push(`[EVENT] Соединение закрыто, выполнено запросов: ${queries}`);
  });
  connection.on('error', (error) => {
    log.push(`[EVENT] Ошибка: ${error.message}`);
  });

  log.push(`[EVENT] Подключение к БД ${connection.database}...`);
  connection.connect();

  const queries = [
    'SELECT * FROM students',
    "INSERT INTO students (name) VALUES ('Иван')",
  ];
  for (const sql of queries) {
    log.push(`[EVENT] Выполнение запроса: ${sql}`);
    connection.query(sql);
  }

  log.push('[EVENT] Закрытие соединения');
  connection.close();

  return { log, connection };
}

/** Корректная обработка события error, когда слушатель подключён. */
function demoError() {
  const log = [];
  const connection = new DatabaseConnection();

  connection.on('error', (error) => {
    log.push(`[EVENT] Ошибка: ${error.message}`);
  });

  log.push('Слушатель error подключён: emit("error") не выбросит исключение');
  connection.error('Connection timeout');
  log.push(
    `Слушателей на "error": ${connection.listenerCount('error')}, ` +
      'обработка завершена без падения',
  );
  log.push('(без слушателя error — процесс упал бы с исключением)');

  return { log };
}

/** Демонстрация падения: error без единого слушателя. */
function crashWithoutListener(stdout) {
  stdout.write(`${section(`Падение без слушателя error (группа ${GROUP})`)}\n`);
  stdout.write('Создано соединение без подписки на "error"\n');
  stdout.write('Эмитирую событие "error"...\n');
  new DatabaseConnection().error('Connection timeout');
}

function render(demo, sectionName = 'all') {
  const lines = [section(`DatabaseConnection (группа ${GROUP})`)];

  if (sectionName === 'all' || sectionName === 'class') {
    lines.push('--- Класс ---', ...describeClass());
  }
  if (sectionName === 'all' || sectionName === 'run') {
    lines.push('--- connect / query / close ---', ...demo.scenario.log);
  }
  if (sectionName === 'all' || sectionName === 'error') {
    lines.push('--- Демонстрация ошибки ---', ...demo.error.log);
  }

  return lines;
}

function run(argv = [], io = {}) {
  const options = parseArgs(argv);
  const stdout = io.stdout || process.stdout;

  if (options.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (options.error) {
    // options.error — строка с описанием проблемы разбора аргументов
    stdout.write(`Ошибка: ${options.error}\n\n${USAGE}\n`);
    return 1;
  }

  if (options.crash) {
    crashWithoutListener(stdout);
    return 0;
  }

  const demo = { scenario: runScenario(), error: demoError() };
  for (const line of render(demo, options.section)) {
    stdout.write(`${line}\n`);
  }
  return 0;
}

module.exports = {
  run,
  render,
  describeClass,
  runScenario,
  demoError,
  crashWithoutListener,
  executeDemoQuery,
  parseArgs,
  DatabaseConnection,
  USAGE,
};

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
