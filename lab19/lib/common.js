'use strict';

/**
 * Лабораторная работа №19. Модуль events.
 *
 * Общие данные и вспомогательные функции, которые используют все задания.
 */

/** Учебная группа, указанная в методичке. */
const GROUP = 'ББМО-01-23';

/** Номер группы студента. */
const GROUP_NUMBER = '478';

/** ФИО студента. */
const STUDENT = 'Супринович Владислав Вадимович';

const LAB = 19;

const pad = (value) => String(value).padStart(2, '0');

/** Локальное время в формате YYYY-MM-DD HH:MM:SS. */
function timestamp(date = new Date()) {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** Склонение существительного: 1 вызов, 2 вызова, 5 вызовов. */
function plural(count, one, few, many) {
  const n = Math.abs(count) % 100;
  const d = n % 10;
  if (n > 10 && n < 20) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
}

/** Аргументы события в виде JSON-массива: ["Иван"]. */
function formatArgs(args) {
  return JSON.stringify(args);
}

/** Имя функции-слушателя или «анонимный». */
function listenerName(listener) {
  return (listener && listener.name) || 'анонимный';
}

/** Заголовок раздела в едином стиле. */
function section(title) {
  return `=== ${title} ===`;
}

module.exports = {
  GROUP,
  GROUP_NUMBER,
  STUDENT,
  LAB,
  timestamp,
  plural,
  formatArgs,
  listenerName,
  section,
};
