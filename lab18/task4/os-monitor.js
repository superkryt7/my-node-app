#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №18, задание 4 (сложный уровень).
 * Мониторинг системы в реальном времени: CPU, память, журнал аномалий.
 *
 * Запуск:
 *   node lab18/task4/os-monitor.js                 # обновление каждые 2 секунды
 *   node lab18/task4/os-monitor.js --once          # первичный сбор данных
 *   node lab18/task4/os-monitor.js --once --verbose
 *   node lab18/task4/os-monitor.js --samples 3 --history
 *   node lab18/task4/os-monitor.js --demo --samples 4 --history
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  GROUP,
  formatNumber,
  calculateCpuUsage,
  formatMonitorLine,
  formatLogLine,
} = require('../lib/format');
const { buildSnapshot, getMemoryInfo } = require('../lib/collect');

const USAGE = `Использование: node lab18/task4/os-monitor.js [опции]

  --interval <мс>     интервал между замерами (по умолчанию 2000)
  --samples <n>       остановиться после n измерений (0 — бесконечно)
  --history           печатать каждое измерение с новой строки
  --once              первичный сбор данных и один расчёт загрузки CPU
  --verbose           подробности расчёта загрузки CPU
  --demo              имитация нагрузки для демонстрации порогов
  --log <файл>        журнал аномалий (по умолчанию monitor.log)
  -h, --help          показать эту справку`;

const DEMO_SAMPLES = [
  { cpuPercent: 12.5, usedPercent: 48.2 },
  { cpuPercent: 78.9, usedPercent: 52.1 },
  { cpuPercent: 92.4, usedPercent: 55.3 },
  { cpuPercent: 45.0, usedPercent: 95.0 },
];

function parseArgs(argv) {
  const options = {
    interval: 2000,
    samples: 0,
    history: false,
    once: false,
    verbose: false,
    demo: false,
    log: 'monitor.log',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--interval') options.interval = Math.max(0, Number(argv[i + 1]) || 0);
    else if (arg === '--samples') options.samples = Math.max(0, Number(argv[i + 1]) || 0);
    else if (arg === '--history') options.history = true;
    else if (arg === '--once') options.once = true;
    else if (arg === '--verbose') options.verbose = true;
    else if (arg === '--demo') options.demo = true;
    else if (arg === '--log') options.log = argv[i + 1] || 'monitor.log';
  }

  return options;
}

/** Печатает «слепок» системы (задание 4, пункт 1). */
function renderSnapshot(snapshot) {
  return [
    `=== Снимок системы (группа ${snapshot.group}) ===`,
    `Метка времени: ${snapshot.timestamp}`,
    `Учебная группа: ${snapshot.studyGroup}`,
    `Платформа: ${snapshot.system.platform} (${snapshot.system.type}), ${snapshot.system.arch}`,
    `Хост: ${snapshot.system.hostname}`,
    `Время работы: ${snapshot.system.uptimeText}`,
    `Процессор: ${snapshot.cpu.model}`,
    `Логических ядер: ${snapshot.cpu.cores}, средняя частота: ${snapshot.cpu.averageMHz} МГц`,
    `Память: ${snapshot.memory.totalGiB} ГБ всего, ${snapshot.memory.freeGiB} ГБ свободно`,
    `Сетевые интерфейсы: ${snapshot.network.count}, основной: ${snapshot.network.primary}`,
    `Пользователь: ${snapshot.user.username} (${snapshot.user.homedir})`,
  ];
}

/** Строка журнала для одной аномалии. */
function buildLogMessages(sample, date = new Date()) {
  const messages = [];
  if (sample.cpuPercent > 50) {
    messages.push(`высокая загрузка CPU ${formatNumber(sample.cpuPercent)}%`);
  }
  if (sample.freePercent < 10) {
    messages.push(`свободной памяти ${formatNumber(sample.freePercent)}%`);
  }
  return messages.map((message) => formatLogLine(message, date));
}

/** Один расчёт загрузки CPU по двум замерам (для --once и мониторинга). */
function measureCpu(previous, current) {
  return calculateCpuUsage(previous, current);
}

function delay(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

function writeLog(file, lines) {
  if (lines.length === 0) return;
  fs.appendFileSync(path.resolve(file), `${lines.join('\n')}\n`, 'utf8');
}

async function collectOnce(options, io = {}, osModule = os) {
  const stdout = io.stdout || io;
  const snapshot = buildSnapshot({ osModule });
  for (const line of renderSnapshot(snapshot)) stdout.write(`${line}\n`);

  const before = osModule.cpus();
  await delay(Math.min(options.interval, 1000));
  const after = osModule.cpus();
  const usage = measureCpu(before, after);
  const memory = getMemoryInfo(osModule.totalmem(), osModule.freemem());

  if (options.verbose) {
    const total = (cpus) => cpus.reduce(
      (sum, cpu) => sum + cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq,
      0,
    );
    const idle = (cpus) => cpus.reduce((sum, cpu) => sum + cpu.times.idle, 0);
    stdout.write('\n=== Расчёт загрузки CPU ===\n');
    stdout.write(`Замер 1: total=${total(before)}, idle=${idle(before)}\n`);
    stdout.write(`Замер 2: total=${total(after)}, idle=${idle(after)}\n`);
    stdout.write(
      `Разница: busy=${usage.busy}, idle=${usage.idle}, total=${usage.total}\n`,
    );
    stdout.write(
      `Формула: busy / total * 100 = ${usage.busy} / ${usage.total} * 100 = ` +
      `${formatNumber(usage.percent)}%\n`,
    );
  }

  stdout.write(`Загрузка CPU за интервал: ${formatNumber(usage.percent)}%\n`);
  stdout.write(
    `Свободно памяти: ${memory.freeGiB} ГБ (${formatNumber(memory.freePercent)}%)\n`,
  );
  return 0;
}

/** Запускает цикл мониторинга; возвращает промис с кодом завершения. */
function monitor(options, io = {}, osModule = os) {
  const stdout = io.stdout || process.stdout;
  const snapshot = buildSnapshot({ osModule });

  for (const line of renderSnapshot(snapshot)) stdout.write(`${line}\n`);
  stdout.write(`\nМониторинг (группа ${GROUP}). Ctrl+C для выхода.\n`);

  return new Promise((resolve) => {
    let index = 0;
    let warnings = 0;
    let stopped = false;
    let lastLineLength = 0;
    let timer = null;

    const finish = (reason) => {
      if (stopped) return;
      stopped = true;
      if (timer) clearTimeout(timer);
      process.removeListener('SIGINT', onSigint);
      if (!options.history) stdout.write('\n');
      if (reason === 'SIGINT') stdout.write('^C\n');
      stdout.write(`Мониторинг остановлен. Предупреждений: ${warnings}\n`);
      resolve(0);
    };

    const onSigint = () => finish('SIGINT');
    process.on('SIGINT', onSigint);

    const next = () => {
      if (stopped) return;

      const sample = options.demo
        ? (() => {
            const preset = DEMO_SAMPLES[index % DEMO_SAMPLES.length];
            const total = osModule.totalmem();
            const freePercent = 100 - preset.usedPercent;
            return {
              cpuPercent: preset.cpuPercent,
              freePercent,
              freeGiB: (total * freePercent) / 100,
            };
          })()
        : null;

      const emit = (measured) => {
        if (stopped) return;
        const formatted = formatMonitorLine(measured.cpuPercent, measured.freePercent, measured.freeGiB);
        if (options.history) {
          stdout.write(`${formatted.line}\n`);
        } else {
          const padding = ' '.repeat(Math.max(0, lastLineLength - formatted.line.length));
          stdout.write(`\r${formatted.line}${padding}`);
          lastLineLength = formatted.line.length;
        }

        const logLines = buildLogMessages(measured);
        if (logLines.length > 0) {
          warnings += logLines.length;
          writeLog(options.log, logLines);
        }

        index += 1;
        if (options.samples > 0 && index >= options.samples) {
          finish('samples');
          return;
        }
        timer = setTimeout(next, options.interval);
      };

      if (options.demo) {
        timer = setTimeout(() => emit(sample), 0);
        return;
      }

      const before = osModule.cpus();
      timer = setTimeout(() => {
        if (stopped) return;
        const after = osModule.cpus();
        const usage = measureCpu(before, after);
        const memory = getMemoryInfo(osModule.totalmem(), osModule.freemem());
        emit({
          cpuPercent: usage.percent,
          freePercent: memory.freePercent,
          freeGiB: memory.freeBytes,
          usage,
        });
      }, options.interval);
    };

    next();
  });
}

async function run(argv = [], io = {}, osModule = os) {
  const options = parseArgs(argv);
  const stdout = io.stdout || process.stdout;

  if (options.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }

  if (options.once) {
    return collectOnce(options, stdout, osModule);
  }

  return monitor(options, io, osModule);
}

module.exports = {
  run,
  parseArgs,
  renderSnapshot,
  buildLogMessages,
  measureCpu,
  collectOnce,
  monitor,
  DEMO_SAMPLES,
  USAGE,
};

if (require.main === module) {
  run(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
