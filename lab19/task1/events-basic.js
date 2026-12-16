#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №19, задание 1 (базовый уровень).
 * Паттерн «Наблюдатель» на классе EventEmitter.
 *
 * Запуск:
 *   node lab19/task1/events-basic.js
 *   node lab19/task1/events-basic.js --only events   # только вывод событий
 *   node lab19/task1/events-basic.js --only emit     # только возвращаемые значения
 */

const { EventEmitter } = require('events');
const { GROUP, section } = require('../lib/common');

const USAGE = `Использование: node lab19/task1/events-basic.js [--only all|events|emit]

  --only <раздел>   all — всё, events — вывод событий, emit — значения emit()`;

const SECTIONS = ['all', 'events', 'emit'];

/** Разбор аргументов командной строки. */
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

/** Создаёт EventEmitter и подписывает три слушателя из методички. */
function createEmitter() {
  const emitter = new EventEmitter();
  const log = [];

  emitter.on('greet', (name) => {
    log.push(`[greet] Привет, ${name}!`);
  });
  emitter.on('info', () => {
    log.push(`[info] Группа: ${GROUP}`);
  });
  emitter.on('bye', () => {
    log.push('[bye] До свидания!');
  });

  return { emitter, log };
}

/**
 * Прогоняет демонстрацию и возвращает блоки вывода.
 * Отдельная функция — чтобы её можно было проверять в автотестах.
 */
function buildDemo() {
  const { emitter, log } = createEmitter();

  // emit() возвращает true, если на событие были подписчики.
  const greetHandled = emitter.emit('greet', 'Иван');
  const infoHandled = emitter.emit('info');
  const byeHandled = emitter.emit('bye');

  // На событие "unknown" никто не подписан — emit() вернёт false.
  const unknownHandled = emitter.emit('unknown');

  return {
    events: log.slice(),
    emit: [
      `Событие "unknown" без слушателей: ${unknownHandled}`,
      `Событие "greet" со слушателями: ${greetHandled}`,
      `Событие "info" со слушателями: ${infoHandled}`,
      `Событие "bye" со слушателями: ${byeHandled}`,
    ],
  };
}

/** Формирует строки отчёта для выбранного раздела. */
function render(demo, sectionName = 'all') {
  const lines = [section(`Демонстрация EventEmitter (группа ${GROUP})`)];

  if (sectionName === 'all' || sectionName === 'events') {
    lines.push('--- Вывод всех событий ---', ...demo.events);
  }
  if (sectionName === 'all' || sectionName === 'emit') {
    lines.push('--- Возвращаемое значение emit() ---', ...demo.emit);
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

module.exports = { run, render, buildDemo, createEmitter, parseArgs, USAGE };

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
