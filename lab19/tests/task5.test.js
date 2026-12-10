'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const task = require('../task5/event-bus');

function sink() {
  const chunks = [];
  const write = (chunk) => chunks.push(chunk);
  return {
    output: () => chunks.join(''),
    write,
    stdout: { write },
  };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('приоритеты сортируют слушателей по убыванию', () => {
  const { log } = task.demoPriorities();
  assert.deepEqual(log, [
    'Зарегистрированы: низкий (0), высокий (10), средний (5)',
    '[priority 10] Высокий приоритет',
    '[priority 5] Средний приоритет',
    '[priority 0] Низкий приоритет',
  ]);
});

test('одинаковый приоритет сохраняет порядок добавления', () => {
  const bus = new task.EventBus();
  const order = [];
  bus.on('x', () => order.push(1), 5);
  bus.on('x', () => order.push(2), 5);
  bus.on('x', () => order.push(3), 5);
  bus.emit('x');
  assert.deepEqual(order, [1, 2, 3]);
});

test('wildcard получает имя события и аргументы', () => {
  const { log } = task.demoWildcard();
  assert.equal(log[0], '[onAny] Событие "greet" с аргументами: ["Иван"]');
  assert.equal(log[1], '[onAny] Событие "info" с аргументами: ["ББМО-01-23"]');
  assert.equal(log[2], 'Слушателей onAny: 1');
});

test('once вызывается ровно один раз и удаляется', () => {
  const { log } = task.demoOnce();
  assert.deepEqual(log.slice(0, 3), ['[tick] Вызов 1', '[tick] Вызов 2', '[tick] Вызов 3']);
  assert.equal(log[3], 'once-слушатель вызван: 1 раз');
  assert.equal(log[4], 'Слушателей на "tick" после вызовов: 1');
});

test('once учитывает приоритет', () => {
  const bus = new task.EventBus();
  const order = [];
  bus.on('x', () => order.push('low'), 0);
  bus.once('x', () => order.push('once-high'), 50);
  bus.emit('x');
  bus.emit('x');
  assert.deepEqual(order, ['once-high', 'low', 'low']);
});

test('off удаляет конкретного слушателя', () => {
  const bus = new task.EventBus();
  function first() {}
  function second() {}
  bus.on('x', first);
  bus.on('x', second);
  assert.equal(bus.listenerCount('x'), 2);
  bus.off('x', first);
  assert.equal(bus.listenerCount('x'), 1);
  assert.deepEqual(bus.listeners('x'), [second]);
});

test('removeAllListeners очищает подписки и wildcard', () => {
  const bus = new task.EventBus();
  bus.on('x', () => {});
  bus.onAny(() => {});
  bus.removeAllListeners();
  assert.equal(bus.listenerCount('x'), 0);
  assert.equal(bus.getMetrics().anyListeners, 0);
});

test('emit возвращает false без слушателей и true с onAny', () => {
  const bus = new task.EventBus();
  assert.equal(bus.emit('none'), false);
  bus.onAny(() => {});
  assert.equal(bus.emit('none'), true);
});

test('ошибка слушателя не прерывает остальные', () => {
  const bus = new task.EventBus();
  const calls = [];
  bus.on('x', () => {
    calls.push('bad');
    throw new Error('boom');
  });
  bus.on('x', () => calls.push('good'));
  bus.emit('x');
  assert.deepEqual(calls, ['bad', 'good']);
  assert.equal(bus.getMetrics().errors.x, 1);
});

test('getMetrics считает события, ошибки и слушателей', () => {
  const { metrics } = task.demoMetrics();
  assert.equal(metrics.group, 'ББМО-01-23');
  assert.deepEqual(metrics.events, { greet: 2, info: 1, tick: 3, test: 2 });
  assert.deepEqual(metrics.errors, { test: 1 });
  assert.equal(metrics.total, 8);
  assert.equal(metrics.listeners.test, 1);
  assert.equal(metrics.listeners.error, 1);
});

test('errorLog содержит группу и имя слушателя', () => {
  const { bus } = task.demoMetrics();
  assert.equal(bus.errorLog.length, 1);
  assert.equal(bus.errorLog[0].group, 'ББМО-01-23');
  assert.equal(bus.errorLog[0].event, 'test');
  assert.equal(bus.errorLog[0].listener, 'test');
});

test('ошибка wildcard-слушателя тоже логируется', () => {
  const bus = new task.EventBus();
  bus.onAny(() => {
    throw new Error('wildcard');
  });
  bus.emit('x');
  assert.equal(bus.getMetrics().errors.x, 1);
  assert.match(bus.errorLog[0].message, /wildcard/);
});

test('слушатель должен быть функцией', () => {
  const bus = new task.EventBus();
  assert.throws(() => bus.on('x', 'nope'), /должен быть функцией/);
  assert.throws(() => bus.onAny(null), /должен быть функцией/);
});

test('parseArgs разбирает --serve, --port и --only', () => {
  const options = task.parseArgs(['--serve', '--port', '4000', '--only', 'once']);
  assert.equal(options.serve, true);
  assert.equal(options.port, 4000);
  assert.equal(options.section, 'once');
  assert.equal(task.parseArgs([]).port, task.DEFAULT_PORT);
});

test('parseArgs отклоняет некорректный порт', () => {
  assert.match(task.parseArgs(['--port', '70000']).error, /некорректный порт/);
  assert.match(task.parseArgs(['--port', 'abc']).error, /некорректный порт/);
});

test('HTTP: /health отвечает 200', async () => {
  const app = await task.startServer({ port: 0, interval: 5000 });
  try {
    const response = await fetch(`http://127.0.0.1:${app.port}/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.group, 'ББМО-01-23');
  } finally {
    await app.close();
  }
});

test('HTTP: /metrics отдаёт метрики и считает запросы', async () => {
  const app = await task.startServer({ port: 0, interval: 5000 });
  try {
    await fetch(`http://127.0.0.1:${app.port}/health`);
    const response = await fetch(`http://127.0.0.1:${app.port}/metrics`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const metrics = await response.json();
    assert.equal(metrics.group, 'ББМО-01-23');
    assert.ok(metrics.events.request >= 2);
    assert.ok(metrics.total >= 2);
    assert.ok(metrics.listeners.request >= 1);
  } finally {
    await app.close();
  }
});

test('HTTP: неизвестный путь отдаёт 404', async () => {
  const app = await task.startServer({ port: 0, interval: 5000 });
  try {
    const response = await fetch(`http://127.0.0.1:${app.port}/unknown`);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, 'Not found');
  } finally {
    await app.close();
  }
});

test('HTTP: главная страница содержит группу', async () => {
  const app = await task.startServer({ port: 0, interval: 5000 });
  try {
    const response = await fetch(`http://127.0.0.1:${app.port}/`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /ББМО-01-23/);
  } finally {
    await app.close();
  }
});

test('HTTP: событие system:memory приходит по данным os', async () => {
  const samples = [];
  const app = await task.startServer({
    port: 0,
    interval: 30,
    onSample: (snapshot) => samples.push(snapshot),
  });
  try {
    await delay(150);
  } finally {
    await app.close();
  }
  assert.ok(samples.length >= 1);
  assert.ok(samples[0].freePercent >= 0 && samples[0].freePercent <= 100);
  assert.ok(samples[0].totalGb > 0);
  assert.ok(samples[0].cpuCount >= 1);
});

test('run демонстрации печатает приоритеты', async () => {
  const io = sink();
  assert.equal(await task.run(['--only', 'priorities'], io), 0);
  assert.match(io.output(), /\[priority 10\] Высокий приоритет/);
  assert.doesNotMatch(io.output(), /Wildcard/);
});

test('run --only metrics печатает сводку', async () => {
  const io = sink();
  assert.equal(await task.run(['--only', 'metrics'], io), 0);
  assert.match(io.output(), /test: 2 вызова \(1 ошибка\)/);
  assert.match(io.output(), /Всего событий: 8/);
});

test('run --help печатает справку', async () => {
  const io = sink();
  assert.equal(await task.run(['--help'], io), 0);
  assert.match(io.output(), /Использование: node lab19\/task5\/event-bus\.js/);
});

test('run с некорректным портом возвращает 1', async () => {
  const io = sink();
  assert.equal(await task.run(['--port', '0'], io), 1);
  assert.match(io.output(), /некорректный порт/);
});

test('render(all) содержит все разделы', () => {
  const lines = task.render(task.buildDemo(), 'all');
  assert.ok(lines.includes('--- Приоритеты ---'));
  assert.ok(lines.includes('--- Wildcard ---'));
  assert.ok(lines.includes('--- Once-кэш ---'));
  assert.ok(lines.includes('--- Обработка ошибок ---'));
  assert.ok(lines.includes('--- Метрики ---'));
});
