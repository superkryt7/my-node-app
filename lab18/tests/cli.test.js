'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');

function runNode(args, options = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: options.cwd || root,
    encoding: 'utf8',
    windowsHide: true,
  });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('CLI: задание 1 выводит информацию о системе', () => {
  const result = runNode(['lab18/task1/os-info.js']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /=== Информация о системе \(группа 478\) ===/);
  assert.match(result.stdout, /Платформа: win32/);
  assert.match(result.stdout, /Вы работаете в Windows/);
  assert.match(result.stdout, /Время работы: .*сек/);
});

test('CLI: задание 1 демонстрирует ветку linux', () => {
  const result = runNode(['lab18/task1/os-info.js', '--platform', 'linux']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Платформа: linux \(демонстрация\)/);
  assert.match(result.stdout, /Вы работаете в Linux/);
});

test('CLI: задание 2 выводит процессор и память', () => {
  const result = runNode(['lab18/task2/os-resources.js', '--only', 'memory']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /=== Информация о памяти ===/);
  assert.match(result.stdout, /Общий объём: .* ГБ/);
  assert.match(result.stdout, /Память в норме/);
});

test('CLI: задание 2 предупреждает о нехватке памяти', () => {
  const result = runNode([
    'lab18/task2/os-resources.js', '--only', 'memory', '--demo-free-percent', '15',
  ]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Демонстрация: свободно 15\.0%/);
  assert.match(result.stdout, /⚠ Свободной памяти меньше 20%/);
});

test('CLI: задание 2 выводит среднюю загрузку с пометкой для Windows', () => {
  const result = runNode(['lab18/task2/os-resources.js', '--only', 'load']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /=== Средняя загрузка системы ===/);
  assert.match(result.stdout, /За 1 минуту: /);
  assert.match(result.stdout, /В Windows значения load average всегда 0\.00/);
});

test('CLI: задание 3 выводит интерфейсы и маскирует MAC', () => {
  const result = runNode(['lab18/task3/os-network.js', '--only', 'network']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /=== Сетевые интерфейсы ===/);
  assert.match(result.stdout, /Всего интерфейсов: \d+/);
  assert.match(result.stdout, /MAC: ([0-9A-F]{2}:){2}[0-9A-F]{2}:\*\*:\*\*:\*\*/i);
});

test('CLI: задание 3 демонстрация маскирования', () => {
  const result = runNode(['lab18/task3/os-network.js', '--demo-mask', 'AA:BB:CC:DD:EE:FF']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Исходный MAC: AA:BB:CC:DD:EE:FF/);
  assert.match(result.stdout, /Замаскированный: AA:BB:CC:\*\*:\*\*:\*\*/);
});

test('CLI: задание 3 информация о пользователе', () => {
  const result = runNode(['lab18/task3/os-network.js', '--only', 'user']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /=== Информация о пользователе ===/);
  assert.match(result.stdout, /Имя пользователя: /);
  assert.match(result.stdout, /Проверка root: /);
});

test('CLI: задание 3 демонстрация root-пользователя', () => {
  const result = runNode(['lab18/task3/os-network.js', '--only', 'user', '--demo-uid', '0']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Демонстрация: UID=0/);
  assert.match(result.stdout, /Проверка root: да — пользователь root/);
});

test('CLI: задание 4 --once выводит снимок и расчёт CPU', () => {
  const result = runNode(['lab18/task4/os-monitor.js', '--once', '--interval', '20']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /=== Снимок системы \(группа 478\) ===/);
  assert.match(result.stdout, /Загрузка CPU за интервал: /);
  assert.match(result.stdout, /Свободно памяти: /);
});

test('CLI: задание 4 демонстрационный мониторинг пишет журнал', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab18-cli-'));
  const logPath = path.join(dir, 'monitor.log');
  const result = runNode([
    path.join(root, 'lab18/task4/os-monitor.js'),
    '--demo', '--samples', '2', '--interval', '10', '--history', '--log', logPath,
  ], { cwd: dir });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /CPU: 12\.5%/);
  assert.match(result.stdout, /CPU: 78\.9%.*⚠ предупреждение/);
  assert.match(result.stdout, /Мониторинг остановлен\. Предупреждений: 1/);

  const log = fs.readFileSync(logPath, 'utf8');
  assert.match(log, /\[478\] Предупреждение: высокая загрузка CPU 78\.9%/);
});
