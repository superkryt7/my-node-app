'use strict';

/**
 * Лабораторная работа №18.
 * Общие константы и функции форматирования для всех заданий.
 * Здесь нет обращений к модулю os: функции получают данные аргументами,
 * поэтому их легко проверить тестами.
 */

const GROUP = '478';
const STUDY_GROUP = 'ББМО-01-23';
const LAB = '№18';

const PLATFORM_MESSAGES = {
  win32: 'Вы работаете в Windows',
  linux: 'Вы работаете в Linux',
  darwin: 'Вы работаете в macOS',
};

/** Человекочитаемое имя платформы; для неизвестной платформы — отдельная строка. */
function platformMessage(platform) {
  return PLATFORM_MESSAGES[platform] || 'Неизвестная платформа';
}

/** Секунды -> «3 ч 25 мин 12 сек» (дни добавляются только при необходимости). */
function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  const parts = [];
  if (days > 0) parts.push(`${days} д`);
  if (days > 0 || hours > 0) parts.push(`${hours} ч`);
  parts.push(`${minutes} мин`);
  parts.push(`${secs} сек`);
  return parts.join(' ');
}

/** Байты -> гигабайты с двумя знаками после запятой. */
function formatGiB(bytes) {
  return (Number(bytes) / 1024 ** 3).toFixed(2);
}

/** Число с фиксированным количеством знаков (для процентов и частот). */
function formatNumber(value, digits = 1) {
  return Number(value).toFixed(digits);
}

/** Маскирование MAC-адреса: AA:BB:CC:**:**:*  */
function maskMac(mac) {
  if (typeof mac !== 'string' || mac.length === 0) return '—';
  const parts = mac.split(':');
  if (parts.length < 6) return mac;
  return `${parts.slice(0, 3).join(':')}:**:**:**`;
}

/** ISO-подобная локальная метка времени: YYYY-MM-DD HH:MM:SS. */
function formatTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** Загрузка CPU по разнице двух замеров os.cpus(). */
function calculateCpuUsage(previous, current) {
  let idleDiff = 0;
  let totalDiff = 0;

  const length = Math.min(previous.length, current.length);
  for (let i = 0; i < length; i += 1) {
    const before = previous[i].times;
    const after = current[i].times;
    const beforeTotal = before.user + before.nice + before.sys + before.idle + before.irq;
    const afterTotal = after.user + after.nice + after.sys + after.idle + after.irq;

    idleDiff += after.idle - before.idle;
    totalDiff += afterTotal - beforeTotal;
  }

  if (totalDiff <= 0) {
    return { idle: idleDiff, busy: 0, total: totalDiff, percent: 0 };
  }

  const busy = totalDiff - idleDiff;
  return {
    idle: idleDiff,
    busy,
    total: totalDiff,
    percent: (busy / totalDiff) * 100,
  };
}

/** Статус загрузки CPU по порогам из методички: > 80 критично, > 50 предупреждение. */
function cpuStatus(percent) {
  if (percent > 80) return { level: 'critical', marker: '⚠⚠', label: 'критично' };
  if (percent > 50) return { level: 'warning', marker: '⚠', label: 'предупреждение' };
  return { level: 'normal', marker: '', label: 'норма' };
}

/** Статус памяти: меньше 10% свободно — критично, меньше 20% — предупреждение. */
function memoryStatus(freePercent) {
  if (freePercent < 10) return { level: 'critical', label: 'мало свободной памяти' };
  if (freePercent < 20) return { level: 'warning', label: 'свободной памяти меньше 20%' };
  return { level: 'normal', label: 'память в норме' };
}

/** Строка мониторинга: CPU, RAM и статусы. */
function formatMonitorLine(cpuPercent, freePercent, freeGiB) {
  const cpu = cpuStatus(cpuPercent);
  const memory = memoryStatus(freePercent);

  const cpuPart = `CPU: ${formatNumber(cpuPercent)}%`;
  const memoryPart = `RAM: ${formatNumber(100 - freePercent)}% (${formatGiB(freeGiB)} ГБ свободно)`;

  let status = '— норма';
  if (cpu.level === 'critical' || memory.level === 'critical') {
    status = `${cpu.level === 'critical' ? cpu.marker : '⚠'} критично`;
  } else if (cpu.level === 'warning' || memory.level === 'warning') {
    status = '⚠ предупреждение';
  }

  const extra = [];
  if (cpu.level !== 'normal') extra.push(cpu.label === 'критично' ? 'CPU критично' : 'CPU предупреждение');
  if (memory.level !== 'normal') extra.push(memory.label);

  return {
    line: `${cpuPart} | ${memoryPart} ${status}`,
    anomalies: extra,
    cpu,
    memory,
  };
}

/** Строка лога в формате [YYYY-MM-DD HH:MM:SS] [ГРУППА] Предупреждение: ... */
function formatLogLine(message, date = new Date(), group = GROUP) {
  return `[${formatTimestamp(date)}] [${group}] Предупреждение: ${message}`;
}

module.exports = {
  GROUP,
  STUDY_GROUP,
  LAB,
  PLATFORM_MESSAGES,
  platformMessage,
  formatUptime,
  formatGiB,
  formatNumber,
  maskMac,
  formatTimestamp,
  calculateCpuUsage,
  cpuStatus,
  memoryStatus,
  formatMonitorLine,
  formatLogLine,
};
