#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №18, задание 2 (средний уровень).
 * Информация о процессоре, оперативной памяти и средней загрузке системы.
 *
 * Запуск:
 *   node lab18/task2/os-resources.js
 *   node lab18/task2/os-resources.js --only cpu
 *   node lab18/task2/os-resources.js --only memory
 *   node lab18/task2/os-resources.js --only load
 *   node lab18/task2/os-resources.js --demo-free-percent 15   # демонстрация предупреждения
 */

const os = require('os');
const { GROUP, STUDY_GROUP, formatNumber, memoryStatus } = require('../lib/format');
const { getCpuInfo, getMemoryInfo, getLoadAverage } = require('../lib/collect');

const USAGE = `Использование: node lab18/task2/os-resources.js [опции]

  --only <cpu|memory|load>     вывести только выбранный раздел
  --demo-free-percent <0-100>  смоделировать процент свободной памяти
  -h, --help                   показать эту справку`;

function parseArgs(argv) {
  const options = { only: 'all', demoFreePercent: null, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--only') options.only = argv[i + 1] || 'all';
    else if (arg === '--demo-free-percent') options.demoFreePercent = Number(argv[i + 1]);
  }

  return options;
}

/** Раздел «Процессор». */
function renderCpu(cpu) {
  const lines = [
    '=== Информация о процессоре ===',
    `Количество логических ядер: ${cpu.cores}`,
    `Модель процессора: ${cpu.model}`,
    `Частота ядер (МГц): ${cpu.frequencies.join(', ')}`,
    `Средняя частота: ${cpu.averageMHz} МГц`,
  ];
  return lines;
}

/** Раздел «Память»; при необходимости подменяет процент свободной памяти. */
function renderMemory(memory, demoFreePercent = null) {
  let freePercent = memory.freePercent;
  let freeGiB = memory.freeGiB;
  let usedPercent = memory.usedPercent;
  let usedGiB = memory.usedGiB;
  let demo = false;

  if (Number.isFinite(demoFreePercent) && demoFreePercent >= 0 && demoFreePercent <= 100) {
    demo = true;
    freePercent = demoFreePercent;
    usedPercent = 100 - demoFreePercent;
    freeGiB = ((memory.totalBytes * freePercent) / 100 / 1024 ** 3).toFixed(2);
    usedGiB = ((memory.totalBytes * usedPercent) / 100 / 1024 ** 3).toFixed(2);
  }

  const status = memoryStatus(freePercent);
  const marker = status.level === 'normal' ? '' : '⚠ ';
  const statusText = status.level === 'normal'
    ? 'Память в норме'
    : `${marker}${status.label[0].toUpperCase()}${status.label.slice(1)}`;

  const lines = [
    '=== Информация о памяти ===',
    `Общий объём: ${memory.totalGiB} ГБ`,
    `Свободно: ${freeGiB} ГБ (${formatNumber(freePercent)}%)`,
    `Использовано: ${usedGiB} ГБ (${formatNumber(usedPercent)}%)`,
    `Группа: ${GROUP} (учебная ${STUDY_GROUP})`,
  ];

  if (demo) lines.push(`Демонстрация: свободно ${formatNumber(freePercent)}% (порог — 20%)`);
  lines.push(statusText);
  return lines;
}

/** Раздел «Средняя загрузка». */
function renderLoad(load) {
  const [one, five, fifteen] = load.values;
  return [
    '=== Средняя загрузка системы ===',
    `За 1 минуту: ${formatNumber(one, 2)}`,
    `За 5 минут: ${formatNumber(five, 2)}`,
    `За 15 минут: ${formatNumber(fifteen, 2)}`,
    load.note,
  ];
}

function run(argv = [], io = {}, osModule = os, data = {}) {
  const options = parseArgs(argv);
  const stdout = io.stdout || process.stdout;

  if (options.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }

  const cpus = data.cpus || osModule.cpus();
  const cpu = getCpuInfo(cpus);
  const memory = getMemoryInfo(
    data.totalmem === undefined ? osModule.totalmem() : data.totalmem,
    data.freemem === undefined ? osModule.freemem() : data.freemem,
  );
  const load = getLoadAverage(osModule.platform(), data.loadavg || osModule.loadavg());

  const sections = [];
  if (options.only === 'all' || options.only === 'cpu') sections.push(...renderCpu(cpu));
  if (options.only === 'all' || options.only === 'memory') {
    sections.push(...renderMemory(memory, options.demoFreePercent));
  }
  if (options.only === 'all' || options.only === 'load') sections.push(...renderLoad(load));

  for (const line of sections) stdout.write(`${line}\n`);
  return 0;
}

module.exports = { run, parseArgs, renderCpu, renderMemory, renderLoad, USAGE };

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
