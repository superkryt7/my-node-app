'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  parseArgs,
  renderSnapshot,
  buildLogMessages,
  measureCpu,
  collectOnce,
  monitor,
  DEMO_SAMPLES,
} = require('../task4/os-monitor');
const { buildSnapshot } = require('../lib/collect');

function createIo() {
  let stdout = '';
  return {
    stdout: { write: (chunk) => { stdout += chunk; }, isTTY: false },
    text: () => stdout,
  };
}

test('монитор: параметры по умолчанию', () => {
  const options = parseArgs([]);
  assert.equal(options.interval, 2000);
  assert.equal(options.samples, 0);
  assert.equal(options.history, false);
  assert.equal(options.once, false);
  assert.equal(options.demo, false);
  assert.equal(options.log, 'monitor.log');
});

test('монитор: разбор всех опций', () => {
  const options = parseArgs([
    '--interval', '500', '--samples', '3', '--history',
    '--once', '--verbose', '--demo', '--log', 'custom.log',
  ]);
  assert.equal(options.interval, 500);
  assert.equal(options.samples, 3);
  assert.equal(options.history, true);
  assert.equal(options.once, true);
  assert.equal(options.verbose, true);
  assert.equal(options.demo, true);
  assert.equal(options.log, 'custom.log');
});

test('монитор: слепок содержит все ключевые показатели', () => {
  const snapshot = buildSnapshot({
    osModule: {
      platform: () => 'win32', type: () => 'Windows_NT', arch: () => 'x64',
      release: () => '10.0.19045', hostname: () => 'PC', uptime: () => 3600,
    },
    cpus: [{ model: 'CPU', speed: 2400 }],
    totalmem: 8 * 1024 ** 3,
    freemem: 4 * 1024 ** 3,
    networkInterfaces: {
      Ethernet: [{ address: '192.168.0.2', family: 'IPv4', mac: 'AA:BB:CC:DD:EE:FF', internal: false }],
    },
    userInfo: { username: 'student', uid: -1, gid: -1, homedir: 'C:\\Users\\student' },
    env: { ComSpec: 'cmd.exe' },
    date: new Date(2026, 11, 9, 20, 0, 0),
  });
  const text = renderSnapshot(snapshot).join('\n');
  assert.match(text, /Снимок системы \(группа 478\)/);
  assert.match(text, /Метка времени: 2026-12-09 20:00:00/);
  assert.match(text, /Логических ядер: 1/);
  assert.match(text, /Память: 8\.00 ГБ всего, 4\.00 ГБ свободно/);
  assert.match(text, /Пользователь: student/);
});

test('монитор: аномалия CPU пишется в журнал', () => {
  const date = new Date(2026, 11, 9, 21, 30, 0);
  const lines = buildLogMessages({ cpuPercent: 78.9, freePercent: 47.9 }, date);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /\[2026-12-09 21:30:00\] \[478\] Предупреждение: высокая загрузка CPU 78\.9%/);
});

test('монитор: аномалия памяти пишется в журнал', () => {
  const lines = buildLogMessages({ cpuPercent: 10, freePercent: 5 }, new Date(2026, 0, 1, 0, 0, 0));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /свободной памяти 5\.0%/);
});

test('монитор: две аномалии дают две записи', () => {
  const lines = buildLogMessages({ cpuPercent: 95, freePercent: 4 }, new Date(2026, 0, 1, 0, 0, 0));
  assert.equal(lines.length, 2);
});

test('монитор: расчёт загрузки CPU через measureCpu', () => {
  const before = [{ times: { user: 100, nice: 0, sys: 50, idle: 850, irq: 0 } }];
  const after = [{ times: { user: 150, nice: 0, sys: 60, idle: 1750, irq: 0 } }];
  assert.equal(measureCpu(before, after).percent.toFixed(2), '6.25');
});

test('монитор: демонстрационные образцы покрывают все пороги', () => {
  assert.ok(DEMO_SAMPLES.some((sample) => sample.cpuPercent <= 50));
  assert.ok(DEMO_SAMPLES.some((sample) => sample.cpuPercent > 50 && sample.cpuPercent <= 80));
  assert.ok(DEMO_SAMPLES.some((sample) => sample.cpuPercent > 80));
  assert.ok(DEMO_SAMPLES.some((sample) => 100 - sample.usedPercent < 10));
});

test('монитор: --once собирает снимок и считает загрузку CPU', async () => {
  let call = 0;
  const before = [{ times: { user: 100, nice: 0, sys: 50, idle: 850, irq: 0 } }];
  const after = [{ times: { user: 150, nice: 0, sys: 60, idle: 1750, irq: 0 } }];
  const fakeOs = {
    platform: () => 'win32', type: () => 'Windows_NT', arch: () => 'x64',
    release: () => '10.0.19045', hostname: () => 'PC', uptime: () => 60,
    cpus: () => (call++ === 0 ? before : after),
    totalmem: () => 8 * 1024 ** 3,
    freemem: () => 4 * 1024 ** 3,
    networkInterfaces: () => ({}),
    userInfo: () => ({ username: 'student', uid: -1, gid: -1, homedir: 'C:\\Users\\student' }),
    loadavg: () => [0, 0, 0],
  };

  const io = createIo();
  const code = await collectOnce({ interval: 10, verbose: true }, io, fakeOs);
  assert.equal(code, 0);
  assert.match(io.text(), /=== Расчёт загрузки CPU ===/);
  assert.match(io.text(), /Формула: busy \/ total \* 100 = 60 \/ 960 \* 100 = 6\.3%/);
  assert.match(io.text(), /Загрузка CPU за интервал: 6\.3%/);
});

test('монитор: демонстрационный цикл из 4 измерений и журнал', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab18-monitor-'));
  const logPath = path.join(dir, 'monitor.log');
  const fakeOs = {
    platform: () => 'win32', type: () => 'Windows_NT', arch: () => 'x64',
    release: () => '10.0.19045', hostname: () => 'PC', uptime: () => 60,
    cpus: () => [{ model: 'CPU', speed: 2400 }],
    totalmem: () => 16 * 1024 ** 3,
    freemem: () => 8 * 1024 ** 3,
    networkInterfaces: () => ({}),
    userInfo: () => ({ username: 'student', uid: -1, gid: -1, homedir: 'C:\\Users\\student' }),
    loadavg: () => [0, 0, 0],
  };

  const io = createIo();
  const code = await monitor(
    { interval: 1, samples: 4, history: true, demo: true, log: logPath },
    io,
    fakeOs,
  );

  assert.equal(code, 0);
  const lines = io.text().split('\n').filter((line) => line.startsWith('CPU:'));
  assert.equal(lines.length, 4);
  assert.match(lines[1], /⚠ предупреждение/);
  assert.match(lines[2], /⚠⚠ критично/);
  assert.match(io.text(), /Мониторинг остановлен\. Предупреждений: 3/);

  const log = fs.readFileSync(logPath, 'utf8').trim().split('\n');
  assert.equal(log.length, 3);
  assert.match(log[0], /\[478\] Предупреждение: высокая загрузка CPU 78\.9%/);
  assert.match(log[2], /свободной памяти 5\.0%/);
});
