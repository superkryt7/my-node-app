'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const task = require('../task2/events-once');

function sink() {
  const chunks = [];
  const write = (chunk) => chunks.push(chunk);
  return {
    output: () => chunks.join(''),
    write,
    stdout: { write },
  };
}

test('on вызывается каждый раз, once — только один', () => {
  const demo = task.demoOnOnce();
  assert.deepEqual(demo.log, [
    '[tick #1] on-слушатель',
    '[tick #1] once-слушатель',
    '[tick #2] on-слушатель',
    '[tick #3] on-слушатель',
  ]);
  assert.deepEqual(demo.counts, [
    'on-слушатель вызван: 3 раза',
    'once-слушатель вызван: 1 раз',
  ]);
});

test('listenerCount и listeners возвращают подписки', () => {
  const demo = task.demoCount();
  assert.equal(demo.log[0], 'Слушателей на "demo" (listenerCount): 3');
  assert.match(demo.log[1], /массив из 3 элементов/);
  assert.match(demo.log[2], /firstListener, secondListener, thirdListener/);
});

test('removeListener удаляет одного слушателя', () => {
  const demo = task.demoRemove();
  assert.equal(demo.log[0], 'Слушателей до удаления: 3');
  assert.equal(demo.log[1], 'Слушателей после удаления одного: 2');
  assert.match(demo.log[2], /firstListener, thirdListener/);
  assert.equal(demo.log[3], 'Слушателей после removeAllListeners: 0');
});

test('слушатели вызываются в порядке добавления', () => {
  const demo = task.demoOrder();
  assert.deepEqual(demo.log, [
    '1. Первый слушатель (группа ББМО-01-23)',
    '2. Второй слушатель',
    '3. Третий слушатель',
  ]);
});

test('render(all) содержит все четыре раздела', () => {
  const lines = task.render(task.buildDemo(), 'all');
  assert.ok(lines.includes('--- Сравнение on и once ---'));
  assert.ok(lines.includes('--- listenerCount() и listeners() ---'));
  assert.ok(lines.includes('--- removeListener() и removeAllListeners() ---'));
  assert.ok(lines.includes('--- Порядок вызова ---'));
});

test('render(remove) показывает только управление подписками', () => {
  const lines = task.render(task.buildDemo(), 'remove');
  assert.ok(lines.includes('--- removeListener() и removeAllListeners() ---'));
  assert.ok(!lines.includes('--- Порядок вызова ---'));
});

test('parseArgs проверяет раздел и аргументы', () => {
  assert.equal(task.parseArgs(['--only', 'order']).section, 'order');
  assert.match(task.parseArgs(['--only', 'x']).error, /неизвестный раздел/);
  assert.match(task.parseArgs(['--x']).error, /неизвестный аргумент/);
});

test('run печатает выбранный раздел', () => {
  const io = sink();
  assert.equal(task.run(['--only', 'count'], io), 0);
  assert.match(io.output(), /listenerCount/);
  assert.doesNotMatch(io.output(), /Порядок вызова/);
});

test('run с --help печатает справку', () => {
  const io = sink();
  assert.equal(task.run(['--help'], io), 0);
  assert.match(io.output(), /Использование: node lab19\/task2\/events-once\.js/);
});
