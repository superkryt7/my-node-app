/**
 * Лабораторная работа №14. Задание 3.
 * Рекурсивный поиск и фильтрация файлов, построение статистики.
 *
 * Использование:
 *   node task3-scan-directory.js [путь]
 *
 * Если путь не указан, анализируется текущая директория.
 * Вариант 18 (16-20): дополнительно ищутся файлы, в имени которых есть "18".
 */

const fsp = require('fs/promises');
const path = require('path');

const VARIANT = 18;
const REPORT_FILE = `report_${VARIANT}.json`;

// Служебные каталоги пропускаем, чтобы отчёт оставался читаемым.
const IGNORED_DIRECTORIES = new Set(['.git', 'node_modules']);

/**
 * Форматирует размер в байтах в удобочитаемый вид.
 * @param {number} bytes
 * @returns {string}
 */
function formatSize(bytes) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} КБ`;
  }
  return `${bytes} байт`;
}

/**
 * Рекурсивно обходит директорию и собирает статистику.
 * @param {string} dir
 * @param {Object} state
 */
async function scanDirectory(dir, state) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORIES.has(entry.name)) {
        continue;
      }

      state.totalFolders += 1;
      await scanDirectory(fullPath, state);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const stats = await fsp.stat(fullPath);
    const extension = path.extname(entry.name).toLowerCase() || '(без расширения)';

    state.totalFiles += 1;
    state.totalSize += stats.size;

    const group = state.byExtension.get(extension) || { count: 0, size: 0 };
    group.count += 1;
    group.size += stats.size;
    state.byExtension.set(extension, group);

    state.files.push({
      path: fullPath,
      name: entry.name,
      extension,
      size: stats.size,
    });

    // Дополнительное условие вариантов 16-20.
    if (entry.name.includes(String(VARIANT))) {
      state.matchingVariant.push(fullPath);
    }
  }
}

async function main() {
  const targetArg = process.argv[2] || '.';
  const targetDir = path.resolve(targetArg);

  // Проверяем, что путь существует и является директорией.
  const targetStats = await fsp.stat(targetDir);
  if (!targetStats.isDirectory()) {
    throw new Error(`Путь не является директорией: ${targetArg}`);
  }

  const state = {
    totalFolders: 0,
    totalFiles: 0,
    totalSize: 0,
    byExtension: new Map(),
    files: [],
    matchingVariant: [],
  };

  await scanDirectory(targetDir, state);

  // Сортируем файлы по размеру для топ-5.
  const bySizeDesc = [...state.files].sort((a, b) => b.size - a.size);
  const bySizeAsc = [...state.files].sort((a, b) => a.size - b.size);

  const topLargest = bySizeDesc.slice(0, 5);
  const topSmallest = bySizeAsc.slice(0, 5);

  // Формируем отчёт.
  const report = {
    directory: targetDir,
    generatedAt: new Date().toISOString(),
    variant: VARIANT,
    totalFolders: state.totalFolders,
    totalFiles: state.totalFiles,
    totalSizeBytes: state.totalSize,
    totalSize: formatSize(state.totalSize),
    byExtension: [...state.byExtension.entries()]
      .sort((a, b) => b[1].size - a[1].size)
      .map(([extension, group]) => ({
        extension,
        count: group.count,
        sizeBytes: group.size,
        size: formatSize(group.size),
      })),
    top5Largest: topLargest.map((file) => ({
      path: file.path,
      name: file.name,
      sizeBytes: file.size,
      size: formatSize(file.size),
    })),
    top5Smallest: topSmallest.map((file) => ({
      path: file.path,
      name: file.name,
      sizeBytes: file.size,
      size: formatSize(file.size),
    })),
    filesMatchingVariant: state.matchingVariant,
  };

  await fsp.writeFile(REPORT_FILE, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  // Выводим статистику в консоль.
  console.log(`Анализ директории: ${targetArg}`);
  console.log('');
  console.log(`Общее количество папок: ${state.totalFolders}`);
  console.log(`Общее количество файлов: ${state.totalFiles}`);
  console.log(
    `Общий размер: ${formatSize(state.totalSize)} ` +
      `(${state.totalSize.toLocaleString('ru-RU')} байт)`
  );

  console.log('\nРасширения файлов:');
  if (report.byExtension.length === 0) {
    console.log('  файлов не найдено');
  } else {
    for (const group of report.byExtension) {
      console.log(
        `  ${group.extension}: ${group.count} файлов (${group.size})`
      );
    }
  }

  console.log('\nТоп-5 самых больших файлов:');
  if (topLargest.length === 0) {
    console.log('  файлов не найдено');
  } else {
    topLargest.forEach((file, index) => {
      console.log(
        `  ${index + 1}. ${file.name} (${formatSize(file.size)}) - ${file.path}`
      );
    });
  }

  console.log('\nТоп-5 самых маленьких файлов:');
  if (topSmallest.length === 0) {
    console.log('  файлов не найдено');
  } else {
    topSmallest.forEach((file, index) => {
      console.log(
        `  ${index + 1}. ${file.name} (${formatSize(file.size)}) - ${file.path}`
      );
    });
  }

  console.log(`\nФайлы, содержащие "${VARIANT}" в названии:`);
  if (state.matchingVariant.length === 0) {
    console.log('  не найдено');
  } else {
    state.matchingVariant.forEach((filePath) => console.log(`  - ${filePath}`));
  }

  console.log(`\nОтчёт сохранён: ${REPORT_FILE}`);
}

main().catch((error) => {
  console.error('Ошибка анализа директории:', error.message);
  process.exitCode = 1;
});
