/**
 * Преобразование книг в CSV и обратно (задание 5).
 */

/**
 * Экранирует значение для CSV.
 * @param {*} value
 * @returns {string}
 */
function escapeValue(value) {
  const text = value === null || value === undefined ? '' : String(value);

  if (/[",\n\r;]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

/**
 * Сериализует список книг в CSV.
 * @param {Array<Object>} books
 * @returns {string}
 */
function toCsv(books) {
  const columns = [
    'id',
    'title',
    'author',
    'year',
    'genre',
    'isbn',
    'copies',
    'availableCopies',
  ];

  const header = columns.join(',');
  const rows = books.map((book) =>
    columns.map((column) => escapeValue(book[column])).join(',')
  );

  return [header, ...rows].join('\n');
}

/**
 * Разбирает одну строку CSV с поддержкой кавычек.
 * @param {string} line
 * @returns {string[]}
 */
function parseLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (inQuotes) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',' || char === ';') {
      values.push(current);
      current = '';
    } else {
      current += char;
    }
  }

  values.push(current);

  return values.map((value) => value.trim());
}

/**
 * Разбирает CSV в массив объектов.
 * Первая строка считается заголовком.
 * @param {string} text
 * @returns {Array<Object>}
 */
function parseCsv(text) {
  const normalized = String(text).replace(/^\uFEFF/, '').trim();

  if (normalized === '') {
    return [];
  }

  const lines = normalized.split(/\r?\n/).filter((line) => line.trim() !== '');
  const header = parseLine(lines[0]).map((name) => name.trim());

  return lines.slice(1).map((line) => {
    const values = parseLine(line);
    const record = {};

    header.forEach((name, index) => {
      record[name] = values[index] ?? '';
    });

    return record;
  });
}

module.exports = { toCsv, parseCsv, parseLine };
