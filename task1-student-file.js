/**
 * Лабораторная работа №14. Задание 1.
 * Создание и чтение файла student_18.txt.
 *
 * Используются только асинхронные методы fs.promises и модуль path.
 */

const fsp = require('fs/promises');
const path = require('path');

const VARIANT = 18;

// Все пути относительны текущей директории.
const FILE_PATH = path.join('.', `student_${VARIANT}.txt`);

const student = {
  fullName: 'Супринович Владислав Вадимович',
  group: '478',
  variant: VARIANT,
};

const favoriteBooks = [
  { title: 'Мастер и Маргарита', author: 'М. Булгаков' },
  { title: 'Преступление и наказание', author: 'Ф. Достоевский' },
  { title: '1984', author: 'Дж. Оруэлл' },
  { title: 'Гарри Поттер', author: 'Дж. Роулинг' },
  { title: 'Война и мир', author: 'Л. Толстой' },
];

/**
 * Форматирует дату в виде YYYY-MM-DD HH:mm:ss.
 * @param {Date} date
 * @returns {string}
 */
function formatDateTime(date) {
  const pad = (value) => String(value).padStart(2, '0');

  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/**
 * Считает количество непустых строк в тексте.
 * @param {string} text
 * @returns {number}
 */
function countNonEmptyLines(text) {
  return text.split(/\r?\n/).filter((line) => line.trim() !== '').length;
}

async function main() {
  const now = new Date();

  // 1-2. Формируем содержимое и создаём файл.
  const lines = [
    `Студент: ${student.fullName}`,
    `Группа: ${student.group}`,
    `Вариант: ${student.variant}`,
    `Дата: ${formatDateTime(now)}`,
    '',
    'Любимые книги:',
    ...favoriteBooks.map(
      (book, index) => `${index + 1}. "${book.title}" - ${book.author}`
    ),
  ];

  await fsp.writeFile(FILE_PATH, `${lines.join('\n')}\n`, 'utf8');
  console.log(`Создан файл: ${FILE_PATH}`);

  // 3. Считаем строки и добавляем итоговую запись в конец файла.
  const createdContent = await fsp.readFile(FILE_PATH, 'utf8');
  const recordsCount = countNonEmptyLines(createdContent);

  await fsp.appendFile(
    FILE_PATH,
    `Количество записей: ${recordsCount}\n`,
    'utf8'
  );

  // 4. Читаем файл и выводим содержимое в отформатированном виде.
  const finalContent = await fsp.readFile(FILE_PATH, 'utf8');

  console.log('Содержимое файла:');
  console.log('─'.repeat(33));
  console.log(finalContent.trimEnd());
  console.log('─'.repeat(33));
}

main().catch((error) => {
  console.error('Ошибка при работе с файлом:', error.message);
  process.exitCode = 1;
});
