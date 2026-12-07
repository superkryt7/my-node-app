/**
 * Лабораторная работа №14. Задание 2.
 * Работа с каталогами: создание структуры, info.txt и README.md,
 * перемещение, переименование и удаление папок.
 *
 * Вариант 18 — чётный, поэтому в каждой папке дополнительно создаётся
 * README.md с текущей датой.
 */

const fsp = require('fs/promises');
const path = require('path');

const VARIANT = 18;
const PROJECT_DIR = `project_${VARIANT}`;

/**
 * Описание структуры проекта: путь папки -> назначение.
 * Порядок важен: родительские папки создаются раньше дочерних.
 */
const directories = [
  { relativePath: '', purpose: 'Корневая папка проекта' },
  { relativePath: 'src', purpose: 'Исходный код проекта' },
  { relativePath: 'src/modules', purpose: 'Модули приложения' },
  { relativePath: 'src/components', purpose: 'Компоненты интерфейса' },
  { relativePath: 'src/utils', purpose: 'Вспомогательные утилиты' },
  { relativePath: 'data', purpose: 'Данные проекта' },
  { relativePath: 'data/input', purpose: 'Входные данные' },
  { relativePath: 'data/output', purpose: 'Результаты обработки' },
  { relativePath: 'temp', purpose: 'Временные файлы' },
];

/**
 * Форматирует дату в виде YYYY-MM-DD.
 * @param {Date} date
 * @returns {string}
 */
function formatDate(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}

/**
 * Рекурсивно выводит дерево каталога.
 * @param {string} dir
 * @param {string} [prefix]
 */
async function printTree(dir, prefix = '') {
  const entries = await fsp.readdir(dir, { withFileTypes: true });

  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) {
      return a.isDirectory() ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const isLast = index === entries.length - 1;
    const branch = isLast ? '└── ' : '├── ';
    const suffix = entry.isDirectory() ? '/' : '';

    console.log(`${prefix}${branch}${entry.name}${suffix}`);

    if (entry.isDirectory()) {
      const childPrefix = prefix + (isLast ? '    ' : '│   ');
      await printTree(path.join(dir, entry.name), childPrefix);
    }
  }
}

/**
 * Создаёт папки, файлы info.txt и README.md.
 * @param {Date} now
 */
async function createStructure(now) {
  for (const directory of directories) {
    const fullPath = path.join(PROJECT_DIR, directory.relativePath);

    await fsp.mkdir(fullPath, { recursive: true });

    await fsp.writeFile(
      path.join(fullPath, 'info.txt'),
      `Назначение папки: ${directory.purpose}\n`,
      'utf8'
    );

    // Дополнительное условие чётного варианта: README.md с текущей датой.
    await fsp.writeFile(
      path.join(fullPath, 'README.md'),
      `# ${path.basename(fullPath)}\n\nДата создания: ${formatDate(now)}\n`,
      'utf8'
    );
  }
}

async function main() {
  const now = new Date();

  // Начинаем с чистого состояния, чтобы скрипт можно было запускать повторно.
  await fsp.rm(PROJECT_DIR, { recursive: true, force: true });

  // 1-3. Создаём структуру и выводим исходное дерево.
  await createStructure(now);

  console.log(`Создана структура каталогов: ${PROJECT_DIR}`);
  console.log(`${PROJECT_DIR}/`);
  await printTree(PROJECT_DIR);

  // 4. Перемещаем temp внутрь data.
  await fsp.rename(
    path.join(PROJECT_DIR, 'temp'),
    path.join(PROJECT_DIR, 'data', 'temp')
  );
  console.log('\nПапка temp перемещена в data/temp');

  // 5. Переименовываем data/output в data/results.
  await fsp.rename(
    path.join(PROJECT_DIR, 'data', 'output'),
    path.join(PROJECT_DIR, 'data', 'results')
  );
  console.log('Папка data/output переименована в data/results');

  // 6. Удаляем data/temp со всем содержимым.
  await fsp.rm(path.join(PROJECT_DIR, 'data', 'temp'), {
    recursive: true,
    force: true,
  });
  console.log('Папка data/temp удалена');

  // 7. Выводим обновлённое дерево.
  console.log('\nОбновлённая структура:');
  console.log(`${PROJECT_DIR}/`);
  await printTree(PROJECT_DIR);
}

main().catch((error) => {
  console.error('Ошибка при работе с каталогами:', error.message);
  process.exitCode = 1;
});
