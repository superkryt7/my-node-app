#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №19, задание 5 (экспертный уровень).
 * EventBus: приоритеты, wildcard-события, once-кэш, метрики и HTTP /metrics.
 *
 * Запуск:
 *   node lab19/task5/event-bus.js                       # демонстрация
 *   node lab19/task5/event-bus.js --only priorities     # один раздел
 *   node lab19/task5/event-bus.js --serve --port 3019   # HTTP-сервер с /metrics
 */

const http = require('http');
const os = require('os');
const { EventEmitter } = require('events');
const { GROUP, section, timestamp, plural, listenerName } = require('../lib/common');

const USAGE = `Использование: node lab19/task5/event-bus.js [--serve] [--port 3019] [--only all|priorities|wildcard|once|errors|metrics]

  --serve           запустить HTTP-сервер с GET /metrics
  --port <номер>    порт HTTP-сервера (по умолчанию 3019)
  --only <раздел>   показать только выбранный раздел демонстрации`;

const SECTIONS = ['all', 'priorities', 'wildcard', 'once', 'errors', 'metrics'];

const DEFAULT_PORT = 3019;

function parseArgs(argv) {
  const options = { section: 'all', serve: false, port: DEFAULT_PORT, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--serve') options.serve = true;
    else if (arg === '--port') {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 1 || value > 65535) {
        return { ...options, error: `некорректный порт: ${argv[i + 1]}` };
      }
      options.port = value;
      i += 1;
    } else if (arg === '--only') {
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

/**
 * Шина событий с приоритетами и метриками.
 *
 * Собственный реестр слушателей нужен потому, что EventEmitter хранит их
 * в порядке добавления, а здесь требуется порядок по убыванию приоритета.
 */
class EventBus extends EventEmitter {
  constructor(options = {}) {
    super();
    this.group = options.group || GROUP;
    this._handlers = new Map();
    this._any = [];
    this._metrics = new Map();
    this._errors = [];
    this._total = 0;
  }

  on(event, listener, priority = 0) {
    return this._add(event, listener, priority, false);
  }

  addListener(event, listener, priority = 0) {
    return this._add(event, listener, priority, false);
  }

  once(event, listener, priority = 0) {
    return this._add(event, listener, priority, true);
  }

  _add(event, listener, priority, once) {
    if (typeof listener !== 'function') {
      throw new TypeError('слушатель должен быть функцией');
    }

    const list = this._handlers.get(event) || [];
    const entry = { listener, priority: Number(priority) || 0, once };

    // Вставка перед первым слушателем с меньшим приоритетом сохраняет
    // порядок добавления внутри одинакового приоритета.
    const index = list.findIndex((item) => item.priority < entry.priority);
    if (index === -1) list.push(entry);
    else list.splice(index, 0, entry);

    this._handlers.set(event, list);
    return this;
  }

  /** Подписка на все события (wildcard). */
  onAny(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('слушатель должен быть функцией');
    }
    this._any.push({ listener });
    return this;
  }

  off(event, listener) {
    const list = this._handlers.get(event);
    if (!list) return this;

    const index = list.findIndex((item) => item.listener === listener);
    if (index !== -1) list.splice(index, 1);
    if (list.length === 0) this._handlers.delete(event);
    return this;
  }

  removeListener(event, listener) {
    return this.off(event, listener);
  }

  removeAllListeners(event) {
    if (event === undefined) {
      this._handlers.clear();
      this._any = [];
    } else {
      this._handlers.delete(event);
    }
    return this;
  }

  listenerCount(event) {
    return (this._handlers.get(event) || []).length;
  }

  listeners(event) {
    return (this._handlers.get(event) || []).map((item) => item.listener);
  }

  emit(event, ...args) {
    const stats = this._metrics.get(event) || { count: 0, errors: 0, lastCalledAt: null };
    this._metrics.set(event, stats);
    stats.count += 1;
    stats.lastCalledAt = timestamp();
    this._total += 1;

    let handled = false;

    // Слушатели конкретного события — по убыванию приоритета.
    for (const entry of (this._handlers.get(event) || []).slice()) {
      handled = true;
      if (entry.once) this.off(event, entry.listener);
      try {
        entry.listener(...args);
      } catch (error) {
        stats.errors += 1;
        this._reportListenerError(event, entry.listener, error);
      }
    }

    // Wildcard-слушатели получают имя события и массив аргументов.
    for (const entry of this._any.slice()) {
      handled = true;
      try {
        entry.listener(event, args);
      } catch (error) {
        stats.errors += 1;
        this._reportListenerError(event, entry.listener, error);
      }
    }

    return handled;
  }

  /** Ошибка слушателя не должна ломать emit(): логируем и продолжаем. */
  _reportListenerError(event, listener, error) {
    const payload = {
      group: this.group,
      event,
      listener: listenerName(listener),
      message: error.message,
      at: timestamp(),
    };
    this._errors.push(payload);

    for (const entry of (this._handlers.get('error') || []).slice()) {
      try {
        entry.listener(payload);
      } catch (_) {
        // Ошибка внутри обработчика error не должна рекурсивно попадать сюда.
      }
    }
  }

  get errorLog() {
    return this._errors.slice();
  }

  getMetrics() {
    const events = {};
    const errors = {};
    const lastCalledAt = {};

    for (const [event, stats] of this._metrics) {
      events[event] = stats.count;
      lastCalledAt[event] = stats.lastCalledAt;
      if (stats.errors > 0) errors[event] = stats.errors;
    }

    const listeners = {};
    for (const [event, list] of this._handlers) {
      if (list.length > 0) listeners[event] = list.length;
    }

    return {
      group: this.group,
      events,
      errors,
      total: this._total,
      listeners,
      lastCalledAt,
      anyListeners: this._any.length,
    };
  }
}

/** Приоритеты: чем выше число, тем раньше вызывается слушатель. */
function demoPriorities() {
  const bus = new EventBus();
  const log = [];

  // Регистрируем нарочно не по порядку приоритета.
  bus.on('priority', () => log.push('[priority 0] Низкий приоритет'), 0);
  bus.on('priority', () => log.push('[priority 10] Высокий приоритет'), 10);
  bus.on('priority', () => log.push('[priority 5] Средний приоритет'), 5);

  log.push('Зарегистрированы: низкий (0), высокий (10), средний (5)');
  bus.emit('priority');

  return { log };
}

/** Wildcard: onAny получает имя события и его аргументы. */
function demoWildcard() {
  const bus = new EventBus();
  const log = [];

  bus.onAny((event, args) => {
    log.push(`[onAny] Событие "${event}" с аргументами: ${JSON.stringify(args)}`);
  });

  bus.emit('greet', 'Иван');
  bus.emit('info', GROUP);
  log.push(`Слушателей onAny: ${bus.getMetrics().anyListeners}`);

  return { log };
}

/** once-кэш: одноразовый слушатель удаляется после первого вызова. */
function demoOnce() {
  const bus = new EventBus();
  const log = [];
  let tick = 0;
  let onceCalls = 0;

  bus.on('tick', () => log.push(`[tick] Вызов ${(tick += 1)}`));
  bus.once('tick', () => {
    onceCalls += 1;
  });

  bus.emit('tick');
  bus.emit('tick');
  bus.emit('tick');

  log.push(`once-слушатель вызван: ${onceCalls} раз`);
  log.push(`Слушателей на "tick" после вызовов: ${bus.listenerCount('tick')}`);

  return { log };
}

/** Обработка ошибок в слушателях и метрики вызовов. */
function demoMetrics() {
  const bus = new EventBus();
  const errors = [];
  let testCalls = 0;

  bus.on(
    'error',
    (payload) => {
      errors.push(
        `[ERROR] [${payload.group}] Ошибка в слушателе "${payload.listener}": ` +
          `${payload.message} (событие "${payload.event}")`,
      );
    },
    100,
  );

  bus.on('greet', () => {});
  bus.on('info', () => {});
  bus.on('tick', () => {});
  bus.on('test', function test(value) {
    testCalls += 1;
    if (value === 'bad') throw new Error('искусственная ошибка слушателя');
  });

  bus.emit('greet');
  bus.emit('greet');
  bus.emit('info');
  bus.emit('tick');
  bus.emit('tick');
  bus.emit('tick');
  bus.emit('test', 'ok');
  bus.emit('test', 'bad');

  const metrics = bus.getMetrics();
  const summary = [];
  for (const [event, count] of Object.entries(metrics.events)) {
    const failed = metrics.errors[event] || 0;
    const suffix = failed > 0
      ? ` (${failed} ${plural(failed, 'ошибка', 'ошибки', 'ошибок')})`
      : '';
    summary.push(`${event}: ${count} ${plural(count, 'вызов', 'вызова', 'вызовов')}${suffix}`);
  }
  summary.push(`Всего событий: ${metrics.total}`);
  summary.push(
    `Слушателей: ${Object.entries(metrics.listeners)
      .map(([event, count]) => `${event}=${count}`)
      .join(', ')}`,
  );

  return { log: errors, summary, metrics, bus, testCalls };
}

function buildDemo() {
  return {
    priorities: demoPriorities(),
    wildcard: demoWildcard(),
    once: demoOnce(),
    metrics: demoMetrics(),
  };
}

function render(demo, sectionName = 'all', group = GROUP) {
  const lines = [section(`EventBus (группа ${group})`)];

  if (sectionName === 'all' || sectionName === 'priorities') {
    lines.push('--- Приоритеты ---', ...demo.priorities.log);
  }
  if (sectionName === 'all' || sectionName === 'wildcard') {
    lines.push('--- Wildcard ---', ...demo.wildcard.log);
  }
  if (sectionName === 'all' || sectionName === 'once') {
    lines.push('--- Once-кэш ---', ...demo.once.log);
  }
  if (sectionName === 'all' || sectionName === 'errors') {
    lines.push('--- Обработка ошибок ---', ...demo.metrics.log);
  }
  if (sectionName === 'all' || sectionName === 'metrics') {
    lines.push('--- Метрики ---', ...demo.metrics.summary);
  }

  return lines;
}

function sendJson(response, status, data) {
  const body = JSON.stringify(data, null, 2);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

function homePage() {
  return `<!DOCTYPE html>
<html lang="ru">
<head><meta charset="utf-8"><title>EventBus — ЛР19</title></head>
<body style="font-family: Segoe UI, sans-serif; padding: 24px">
  <h1>EventBus — лабораторная работа №19</h1>
  <p>Группа: <b>${GROUP}</b></p>
  <p><a href="/metrics">GET /metrics</a> — метрики шины событий</p>
</body>
</html>`;
}

/**
 * Поднимает HTTP-сервер, который эмитит request на каждый запрос,
 * а раз в секунду — system:memory по данным модуля os.
 */
function startServer(options = {}) {
  const bus = new EventBus();
  const onSample = options.onSample || (() => {});
  const requests = [];

  bus.on('request', (request) => {
    requests.push({ ...request, at: timestamp() });
    if (requests.length > 100) requests.shift();
  });
  bus.on('system:memory', (snapshot) => onSample(snapshot));

  const server = http.createServer((request, response) => {
    bus.emit('request', { method: request.method, url: request.url });

    if (request.url === '/health') {
      sendJson(response, 200, { status: 'ok', group: GROUP });
      return;
    }
    if (request.url === '/metrics') {
      sendJson(response, 200, bus.getMetrics());
      return;
    }
    if (request.url === '/') {
      const body = homePage();
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
      });
      response.end(body);
      return;
    }
    sendJson(response, 404, { error: 'Not found', url: request.url });
  });

  const timer = setInterval(() => {
    const total = os.totalmem();
    const free = os.freemem();
    const load = os.loadavg();
    bus.emit('system:memory', {
      at: timestamp(),
      freePercent: Math.round((free / total) * 1000) / 10,
      freeGb: Math.round((free / 1024 ** 3) * 10) / 10,
      totalGb: Math.round((total / 1024 ** 3) * 10) / 10,
      load1: Math.round(load[0] * 100) / 100,
      cpuCount: os.cpus().length,
    });
  }, options.interval || 1000);

  const port = options.port === undefined ? DEFAULT_PORT : Number(options.port);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      resolve({
        bus,
        server,
        requests,
        port: server.address().port,
        close: () =>
          new Promise((done) => {
            clearInterval(timer);
            server.close(() => done());
          }),
      });
    });
  });
}

async function runServer(options, stdout) {
  const app = await startServer({
    port: options.port,
    onSample: (snapshot) => {
      stdout.write(
        `[os] system:memory — свободно ${snapshot.freePercent}% ` +
          `(${snapshot.freeGb} ГБ из ${snapshot.totalGb} ГБ), ` +
          `ядер CPU: ${snapshot.cpuCount}\n`,
      );
    },
  });

  stdout.write(`${section(`HTTP-сервер EventBus (группа ${GROUP})`)}\n`);
  stdout.write('Подписки: "request" (HTTP) и "system:memory" (os)\n');
  stdout.write(`HTTP-сервер запущен: http://localhost:${app.port}\n`);
  stdout.write(`Метрики: GET http://localhost:${app.port}/metrics\n`);
  stdout.write('Ctrl+C — остановка\n');

  await new Promise((resolve) => {
    const stop = () => {
      app.close().then(resolve);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });

  stdout.write('Сервер остановлен.\n');
}

async function run(argv = [], io = {}) {
  const options = parseArgs(argv);
  const stdout = io.stdout || process.stdout;

  if (options.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (options.error) {
    stdout.write(`Ошибка: ${options.error}\n\n${USAGE}\n`);
    return 1;
  }
  if (options.serve) {
    await runServer(options, stdout);
    return 0;
  }

  for (const line of render(buildDemo(), options.section)) {
    stdout.write(`${line}\n`);
  }
  return 0;
}

module.exports = {
  run,
  render,
  buildDemo,
  demoPriorities,
  demoWildcard,
  demoOnce,
  demoMetrics,
  startServer,
  parseArgs,
  EventBus,
  DEFAULT_PORT,
  USAGE,
};

if (require.main === module) {
  run(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
