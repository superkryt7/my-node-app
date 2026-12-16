#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №19, задание 2 (средний уровень).
 * Методы on, once, addListener и управление подписками.
 *
 * Запуск:
 *   node lab19/task2/events-once.js
 *   node lab19/task2/events-once.js --only once|count|remove|order
 */

const { EventEmitter } = require('events');
const { GROUP, section, listenerName } = require('../lib/common');

const USAGE = `Использование: node lab19/task2/events-once.js [--only all|once|count|remove|order]

  once   — сравнение on и once
  count  — listenerCount() и listeners()
  remove — removeListener() и removeAllListeners()
  order  — порядок вызова слушателей`;

const SECTIONS = ['all', 'once', 'count', 'remove', 'order'];

function parseArgs(argv) {
  const options = { section: 'all', help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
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

/** Разница между on (каждый раз) и once (только один раз). */
function demoOnOnce() {
  const emitter = new EventEmitter();
  const log = [];
  let tick = 0;
  let onCount = 0;
  let onceCount = 0;

  emitter.on('tick', () => {
    onCount += 1;
    log.push(`[tick #${tick}] on-слушатель`);
  });
  emitter.once('tick', () => {
    onceCount += 1;
    log.push(`[tick #${tick}] once-слушатель`);
  });

  for (let i = 1; i <= 3; i += 1) {
    tick = i;
    emitter.emit('tick');
  }

  return {
    log,
    counts: [
      `on-слушатель вызван: ${onCount} ${onCount === 1 ? 'раз' : 'раза'}`,
      `once-слушатель вызван: ${onceCount} раз`,
    ],
  };
}

/** listenerCount() и listeners(): сколько и какие слушатели подписаны. */
function demoCount() {
  const emitter = new EventEmitter();

  function firstListener() {}
  function secondListener() {}
  function thirdListener() {}

  emitter.on('demo', firstListener);
  emitter.addListener('demo', secondListener);
  emitter.on('demo', thirdListener);

  const listeners = emitter.listeners('demo');

  return {
    log: [
      `Слушателей на "demo" (listenerCount): ${emitter.listenerCount('demo')}`,
      `listeners("demo") вернул массив из ${listeners.length} элементов`,
      `Имена слушателей: ${listeners.map(listenerName).join(', ')}`,
    ],
  };
}

/** removeListener() удаляет одного слушателя, removeAllListeners() — всех. */
function demoRemove() {
  const emitter = new EventEmitter();

  function firstListener() {}
  function secondListener() {}
  function thirdListener() {}

  emitter.on('demo', firstListener);
  emitter.on('demo', secondListener);
  emitter.on('demo', thirdListener);

  const log = [];
  log.push(`Слушателей до удаления: ${emitter.listenerCount('demo')}`);

  emitter.removeListener('demo', secondListener);
  log.push(`Слушателей после удаления одного: ${emitter.listenerCount('demo')}`);
  log.push(`Остались: ${emitter.listeners('demo').map(listenerName).join(', ')}`);

  emitter.removeAllListeners('demo');
  log.push(`Слушателей после removeAllListeners: ${emitter.listenerCount('demo')}`);

  return { log };
}

/** Слушатели вызываются в порядке добавления. */
function demoOrder() {
  const emitter = new EventEmitter();
  const log = [];

  emitter.on('order', () => log.push(`1. Первый слушатель (группа ${GROUP})`));
  emitter.on('order', () => log.push('2. Второй слушатель'));
  emitter.on('order', () => log.push('3. Третий слушатель'));

  emitter.emit('order');

  return { log };
}

/** Прогоняет все демонстрации и возвращает блоки вывода. */
function buildDemo() {
  return {
    once: demoOnOnce(),
    count: demoCount(),
    remove: demoRemove(),
    order: demoOrder(),
  };
}

function render(demo, sectionName = 'all') {
  const lines = [section(`Методы on, once и управление подписками (группа ${GROUP})`)];

  if (sectionName === 'all' || sectionName === 'once') {
    lines.push('--- Сравнение on и once ---', ...demo.once.log, ...demo.once.counts);
  }
  if (sectionName === 'all' || sectionName === 'count') {
    lines.push('--- listenerCount() и listeners() ---', ...demo.count.log);
  }
  if (sectionName === 'all' || sectionName === 'remove') {
    lines.push('--- removeListener() и removeAllListeners() ---', ...demo.remove.log);
  }
  if (sectionName === 'all' || sectionName === 'order') {
    lines.push('--- Порядок вызова ---', ...demo.order.log);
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
    stdout.write(`Ошибка: ${options.error}\n\n${USAGE}\n`);
    return 1;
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
  demoOnOnce,
  demoCount,
  demoRemove,
  demoOrder,
  parseArgs,
  USAGE,
};

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
