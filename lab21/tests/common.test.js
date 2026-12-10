'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  GROUP,
  STUDENT,
  timestamp,
  plural,
  formatBytes,
  formatElapsed,
  progressBar,
  csvEscape,
  createRandom,
  round1,
  parseArgs,
} = require('../lib/common');

test('константы соответствуют методичке', () => {
  assert.equal(GROUP, 'ББМО-01-23');
  assert.match(STUDENT, /Супринович/);
});

test('timestamp возвращает дату в формате YYYY-MM-DD HH:MM:SS', () => {
  const value = timestamp(new Date(2026, 11, 10, 9, 5, 7));
  assert.equal(value, '2026-12-10 09:05:07');
});

test('plural склоняет слова по числу', () => {
  assert.equal(plural(1, 'чанк', 'чанка', 'чанков'), 'чанк');
  assert.equal(plural(2, 'чанк', 'чанка', 'чанков'), 'чанка');
  assert.equal(plural(5, 'чанк', 'чанка', 'чанков'), 'чанков');
  assert.equal(plural(11, 'чанк', 'чанка', 'чанков'), 'чанков');
  assert.equal(plural(21, 'чанк', 'чанка', 'чанков'), 'чанк');
});

test('formatBytes переводит байты в KB и MB', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(1024 * 1024), '1.00 MB');
  assert.equal(formatBytes(Number.NaN), '0 B');
});

test('formatElapsed выбирает миллисекунды или секунды', () => {
  assert.equal(formatElapsed(250), '250 мс');
  assert.equal(formatElapsed(2500), '2.5 сек');
});

test('progressBar заполняет ровно указанную ширину', () => {
  assert.equal(progressBar(0, 10), '░░░░░░░░░░ 0%');
  assert.equal(progressBar(50, 10), '█████░░░░░ 50%');
  assert.equal(progressBar(100, 10), '██████████ 100%');
  assert.equal(progressBar(150, 10), '██████████ 100%');
  assert.equal(progressBar(-10, 10), '░░░░░░░░░░ 0%');
});

test('csvEscape экранирует кавычки, запятые и переводы строк', () => {
  assert.equal(csvEscape('Иван'), 'Иван');
  assert.equal(csvEscape('Иван, Петров'), '"Иван, Петров"');
  assert.equal(csvEscape('Он сказал "да"'), '"Он сказал ""да"""');
  assert.equal(csvEscape('строка\nвторая'), '"строка\nвторая"');
  assert.equal(csvEscape(null), '');
});

test('createRandom детерминирован для одного seed', () => {
  const first = createRandom(42);
  const second = createRandom(42);
  const left = [first(), first(), first()];
  const right = [second(), second(), second()];
  assert.deepEqual(left, right);
  assert.notEqual(createRandom(1)(), createRandom(2)());
  for (const value of left) {
    assert.ok(value >= 0 && value < 1);
  }
});

test('round1 оставляет один знак после запятой', () => {
  assert.equal(round1(4.25), 4.3);
  assert.equal(round1(3.84), 3.8);
});

test('parseArgs разбирает флаги и значения', () => {
  assert.deepEqual(parseArgs(['--count', '100', '--verbose']), {
    count: 100,
    verbose: true,
  });
  assert.deepEqual(parseArgs(['--name', 'Иван', '--empty']), {
    name: 'Иван',
    empty: true,
  });
});
