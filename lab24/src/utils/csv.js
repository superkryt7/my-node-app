'use strict';

function escapeCsv(value) {
  if (value === null || value === undefined) return '';
  const text = value instanceof Date ? value.toISOString() : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(rows, columns) {
  const header = columns.join(',');
  const lines = rows.map((row) => columns.map((column) => escapeCsv(row[column])).join(','));
  return `${[header, ...lines].join('\n')}\n`;
}

module.exports = {
  escapeCsv,
  toCsv,
};
