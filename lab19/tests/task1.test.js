'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const task = require('../task1/events-basic');

function sink() {
  const chunks = [];
  const write = (chunk) => chunks.push(chunk);
  return {
    output: () => chunks.join(''),
    write,
    stdout: { write },
  };
}

test('createEmitter подписывает greet, info и bye', () => {
  const { emitter } = task.createEmitter();
  assert.equal(emitter.listenerCount('greet'), 1);
  assert.equal(emitter.listenerCount('info'), 1);
  assert.equal(emitter.listenerCount('bye'), 1);
});

test('события выводятся в порядке эмиссии', () => {
  const demo = task.buildDemo();
  assert.deepEqual(demo.events, [
    '[greet] Привет, Иван!',
    '[info] Группа: ББМО-01-23',
    '[bye] До свидания!',
  ]);
});

test('emit возвращает false без слушателей и true со слушателями', () => {
  const demo = task.buildDemo();
  assert.equal(demo.emit[0], 'Событие "unknown" без слушателей: false');
  assert.equal(demo.emit[1], 'Событие "greet" со слушателями: true');
});

test('render(all) содержит оба раздела', () => {
  const lines = task.render(task.buildDemo(), 'all');
  assert.ok(lines[0].includes('группа ББМО-01-23'));
  assert.ok(lines.includes('--- Вывод всех событий ---'));
  assert.ok(lines.includes('--- Возвращаемое значение emit() ---'));
});

test('render(events) не показывает возвращаемые значения', () => {
  const lines = task.render(task.buildDemo(), 'events');
  assert.ok(lines.includes('--- Вывод всех событий ---'));
  assert.ok(!lines.includes('--- Возвращаемое значение emit() ---'));
});

test('render(emit) показывает только emit()', () => {
  const lines = task.render(task.buildDemo(), 'emit');
  assert.ok(!lines.includes('--- Вывод всех событий ---'));
  assert.ok(lines.includes('--- Возвращаемое значение emit() ---'));
});

test('parseArgs разбирает --only', () => {
  assert.equal(task.parseArgs(['--only', 'events']).section, 'events');
  assert.equal(task.parseArgs([]).section, 'all');
  assert.equal(task.parseArgs(['--help']).help, true);
});

test('parseArgs сообщает об ошибке для неизвестного раздела', () => {
  assert.match(task.parseArgs(['--only', 'nope']).error, /неизвестный раздел/);
});

test('run печатает отчёт и возвращает 0', () => {
  const io = sink();
  assert.equal(task.run(['--only', 'emit'], io), 0);
  assert.match(io.output(), /Событие "greet" со слушателями: true/);
});

test('run с --help печатает справку', () => {
  const io = sink();
  assert.equal(task.run(['--help'], io), 0);
  assert.match(io.output(), /Использование: node lab19\/task1\/events-basic\.js/);
});

test('run с ошибкой возвращает 1', () => {
  const io = sink();
  assert.equal(task.run(['--bad'], io), 1);
  assert.match(io.output(), /неизвестный аргумент/);
});
