'use strict';

/**
 * Лабораторная работа №21. Общие данные и вспомогательные функции
 * для работы с потоками Node.js.
 */

/** Номер группы, используемый в выводе заданий. */
const GROUP = '478';

/** Вторая группа для демонстрации фильтрации. */
const OTHER_GROUP = '479';

/** Номер группы студента. */
const GROUP_NUMBER = '478';

/** ФИО студента. */
const STUDENT = 'Супринович Владислав Вадимович';

const LAB = 21;

const pad = (value) => String(value).padStart(2, '0');

/** Локальное время в формате YYYY-MM-DD HH:MM:SS. */
function timestamp(date = new Date()) {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** Склонение: 1 запись, 2 записи, 5 записей. */
function plural(count, one, few, many) {
  const n = Math.abs(count) % 100;
  const d = n % 10;
  if (n > 10 && n < 20) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
}

/** Размер в байтах в человекочитаемом виде. */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Длительность в миллисекундах в секундах с одним знаком. */
function formatDuration(ms) {
  return `${(ms / 1000).toFixed(1)} сек`;
}

/** Компактная длительность: миллисекунды, пока их меньше тысячи. */
function formatElapsed(ms) {
  return ms < 1000 ? `${Math.round(ms)} мс` : formatDuration(ms);
}

/** Пауза на указанное количество миллисекунд. */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Текстовый прогресс-бар.
 *
 * progressBar(40) → «████████░░░░░░░░░░░░ 40%»
 */
function progressBar(percent, width = 20) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = Math.round((value / 100) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)} ${value}%`;
}

/** Экранирует значение для CSV. */
function csvEscape(value) {
  const text = String(value ?? '');
  if (!/[",\n\r]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

/** Детерминированный генератор псевдослучайных чисел (LCG). */
function createRandom(seed = Number(GROUP_NUMBER)) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Округляет число до одного знака после запятой. */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/** Разбирает аргументы вида `--key value` и `--flag`. */
function parseArgs(argv = []) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      result[key] = true;
      continue;
    }
    const asNumber = Number(next);
    result[key] = Number.isFinite(asNumber) && next.trim() !== ''
      ? asNumber
      : next;
    index += 1;
  }
  return result;
}

module.exports = {
  GROUP,
  OTHER_GROUP,
  GROUP_NUMBER,
  STUDENT,
  LAB,
  timestamp,
  plural,
  formatBytes,
  formatDuration,
  formatElapsed,
  sleep,
  progressBar,
  csvEscape,
  createRandom,
  round1,
  parseArgs,
};
