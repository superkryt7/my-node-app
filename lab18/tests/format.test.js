'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  platformMessage,
  formatUptime,
  formatGiB,
  maskMac,
  formatTimestamp,
  calculateCpuUsage,
  cpuStatus,
  memoryStatus,
  formatMonitorLine,
  formatLogLine,
} = require('../lib/format');

test('format: сообщение для win32', () => {
  assert.equal(platformMessage('win32'), 'Вы работаете в Windows');
});

test('format: сообщение для linux', () => {
  assert.equal(platformMessage('linux'), 'Вы работаете в Linux');
});

test('format: сообщение для darwin', () => {
  assert.equal(platformMessage('darwin'), 'Вы работаете в macOS');
});

test('format: неизвестная платформа', () => {
  assert.equal(platformMessage('freebsd'), 'Неизвестная платформа');
});

test('format: время работы без часов', () => {
  assert.equal(formatUptime(0), '0 мин 0 сек');
  assert.equal(formatUptime(59), '0 мин 59 сек');
  assert.equal(formatUptime(192), '3 мин 12 сек');
});

test('format: время работы с часами', () => {
  assert.equal(formatUptime(3 * 3600 + 25 * 60 + 12), '3 ч 25 мин 12 сек');
});

test('format: время работы с днями', () => {
  assert.equal(formatUptime(86400 + 3600 + 60 + 1), '1 д 1 ч 1 мин 1 сек');
});

test('format: гигабайты с двумя знаками', () => {
  assert.equal(formatGiB(16 * 1024 ** 3), '16.00');
  assert.equal(formatGiB(1024 ** 3 * 1.5), '1.50');
});

test('format: MAC-адрес маскируется', () => {
  assert.equal(maskMac('AA:BB:CC:DD:EE:FF'), 'AA:BB:CC:**:**:**');
  assert.equal(maskMac('00:11:22:33:44:55'), '00:11:22:**:**:**');
});

test('format: некорректный MAC не ломает вывод', () => {
  assert.equal(maskMac(''), '—');
  assert.equal(maskMac('AA:BB'), 'AA:BB');
});

test('format: метка времени в локальном формате', () => {
  const date = new Date(2026, 11, 9, 20, 5, 7);
  assert.equal(formatTimestamp(date), '2026-12-09 20:05:07');
});

test('format: расчёт загрузки CPU по двум замерам', () => {
  const before = [{
    times: { user: 100, nice: 0, sys: 50, idle: 850, irq: 0 },
  }];
  const after = [{
    times: { user: 150, nice: 0, sys: 60, idle: 1750, irq: 0 },
  }];
  const usage = calculateCpuUsage(before, after);
  assert.equal(usage.total, 960);
  assert.equal(usage.idle, 900);
  assert.equal(usage.busy, 60);
  assert.equal(usage.percent.toFixed(2), '6.25');
});

test('format: нулевая разница не даёт деления на ноль', () => {
  const sample = [{ times: { user: 1, nice: 0, sys: 1, idle: 1, irq: 0 } }];
  const usage = calculateCpuUsage(sample, sample);
  assert.equal(usage.total, 0);
  assert.equal(usage.percent, 0);
});

test('format: пороги загрузки CPU', () => {
  assert.equal(cpuStatus(10).level, 'normal');
  assert.equal(cpuStatus(50).level, 'normal');
  assert.equal(cpuStatus(50.1).level, 'warning');
  assert.equal(cpuStatus(80).level, 'warning');
  assert.equal(cpuStatus(80.1).level, 'critical');
});

test('format: пороги свободной памяти', () => {
  assert.equal(memoryStatus(25).level, 'normal');
  assert.equal(memoryStatus(19.9).level, 'warning');
  assert.equal(memoryStatus(10).level, 'warning');
  assert.equal(memoryStatus(9.9).level, 'critical');
});

test('format: строка мониторинга в норме', () => {
  const result = formatMonitorLine(12.5, 51.8, 8.23 * 1024 ** 3);
  assert.match(result.line, /CPU: 12\.5%/);
  assert.match(result.line, /RAM: 48\.2% \(8\.23 ГБ свободно\)/);
  assert.match(result.line, /норма/);
  assert.deepEqual(result.anomalies, []);
});

test('format: строка мониторинга с критичной загрузкой CPU', () => {
  const result = formatMonitorLine(92.4, 44.7, 7.1 * 1024 ** 3);
  assert.match(result.line, /⚠⚠ критично/);
  assert.deepEqual(result.anomalies, ['CPU критично']);
});

test('format: строка мониторинга с нехваткой памяти', () => {
  const result = formatMonitorLine(10, 5, 0.8 * 1024 ** 3);
  assert.match(result.line, /критично/);
  assert.ok(result.anomalies.includes('мало свободной памяти'));
});

test('format: запись журнала содержит время и группу', () => {
  const date = new Date(2026, 11, 9, 21, 30, 0);
  assert.equal(
    formatLogLine('высокая загрузка CPU 78.9%', date),
    '[2026-12-09 21:30:00] [478] Предупреждение: высокая загрузка CPU 78.9%',
  );
});
