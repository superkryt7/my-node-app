'use strict';

const GROUP = '478';
const OTHER_GROUP = '479';
const GROUPS = ['478', '479', '480', '481', '482'];
const STUDENT_NAME = 'Супринович Владислав Вадимович';

function formatGrade(grade) {
  if (grade === null || grade === undefined) return 'NULL';
  return Number(grade).toFixed(2);
}

function formatStudent(row) {
  return `_id=${row._id}, name=${row.name}, group=${row.group_name}, ` +
    `course=${row.course}, grade=${formatGrade(row.grade)}`;
}

function formatDurationMs(ms) {
  return `${Number(ms).toFixed(1)}ms`;
}

function formatTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function round(value, digits = 2) {
  if (value === null || value === undefined) return null;
  const factor = 10 ** digits;
  return Math.round(Number(value) * factor) / factor;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  GROUP,
  OTHER_GROUP,
  GROUPS,
  STUDENT_NAME,
  formatGrade,
  formatStudent,
  formatDurationMs,
  formatTimestamp,
  round,
  sleep,
};
