/**
 * Лабораторная работа №14. Задание 5.
 * Копирование и синхронизация файлов с использованием потоков.
 *
 * 1. Создаёт source_18 с 20 файлами разных расширений и размеров,
 *    тремя подпапками и manifest.json.
 * 2. Копирует файлы в backup_18 с сохранением структуры:
 *    .txt/.js/.json — через потоки, изображения — обычным способом,
 *    файлы больше 1 МБ — чанками по 512 КБ.
 * 3. Сравнивает source_18 и backup_18, создаёт sync_report_18.txt.
 * 4. Вариант 18 (16-20): дополнительно архивирует backup_18 в ZIP
 *    с помощью стороннего модуля archiver.
 */

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { pipeline } = require('stream/promises');
const archiver = require('archiver');

const VARIANT = 18;
const SOURCE_DIR = `source_${VARIANT}`;
const BACKUP_DIR = `backup_${VARIANT}`;
const REPORT_FILE = `sync_report_${VARIANT}.txt`;
const ZIP_FILE = `backup_${VARIANT}.zip`;

const CHUNK_SIZE = 512 * 1024; // 512 КБ
const LARGE_FILE_SIZE = 1024 * 1024; // 1 МБ

const STREAM_EXTENSIONS = new Set(['.txt', '.js', '.json']);
const REGULAR_EXTENSIONS = new Set(['.jpg', '.png', '.gif']);

/**
 * 19 файлов в корне source_18. Вместе с manifest.json получится 20.
 */
const rootFiles = [
  { name: 'notes.txt', size: 2 * 1024 },
  { name: 'readme.md', size: 4 * 1024 },
  { name: 'app.js', size: 8 * 1024 },
  { name: 'config.json', size: 1024 },
  { name: 'styles.css', size: 6 * 1024 },
  { name: 'index.html', size: 3 * 1024 },
  { name: 'photo.jpg', size: 300 * 1024 },
  { name: 'logo.png', size: 120 * 1024 },
  { name: 'animation.gif', size: 80 * 1024 },
  { name: 'data.bin', size: 200 * 1024 },
  { name: 'big-report.txt', size: 1.5 * 1024 * 1024 },
  { name: 'archive-data.bin', size: 1.2 * 1024 * 1024 },
  { name: 'users.json', size: 15 * 1024 },
  { name: 'changelog.md', size: 2 * 1024 },
  { name: 'deploy.sh', size: 2 * 1024 },
  { name: 'package.json', size: 1024 },
  { name: 'utils.js', size: 4 * 1024 },
  { name: 'theme.css', size: 3 * 1024 },
  { name: 'LICENSE', size: 1024 },
];

/**
 * Файлы в трёх подпапках.
 */
const nestedFiles = [
  { dir: 'docs', name: 'guide.txt', size: 10 * 1024 },
  { dir: 'docs', name: 'api.md', size: 12 * 1024 },
  { dir: 'docs', name: 'spec.json', size: 3 * 1024 },
  { dir: 'images', name: 'banner.jpg', size: 400 * 1024 },
  { dir: 'images', name: 'icon.png', size: 50 * 1024 },
  { dir: 'scripts', name: 'build.js', size: 7 * 1024 },
  { dir: 'scripts', name: 'deploy.sh', size: 2 * 1024 },
];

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
 * Генерирует содержимое файла в зависимости от расширения.
 * @param {{name: string, size: number}} file
 * @returns {Buffer}
 */
function buildContent(file) {
  const extension = path.extname(file.name).toLowerCase();

  // Бинарные файлы: повторяющийся байт.
  if (['.jpg', '.png', '.gif', '.bin'].includes(extension)) {
    return Buffer.alloc(Math.round(file.size), 0x41 + (file.size % 26));
  }

  // JSON оставляем валидным.
  if (extension === '.json') {
    const padding = 'x'.repeat(Math.max(0, Math.round(file.size) - 120));
    return Buffer.from(
      JSON.stringify(
        { name: file.name, variant: VARIANT, padding },
        null,
        2
      ),
      'utf8'
    );
  }

  const templates = {
    '.txt': `Файл ${file.name}\nВариант ${VARIANT}\n`,
    '.md': `# ${file.name}\n\nЛабораторная работа №14, вариант ${VARIANT}.\n`,
    '.js': `// ${file.name}\n// Вариант ${VARIANT}\n\nfunction demo() {\n  return ${VARIANT};\n}\n\nmodule.exports = { demo };\n`,
    '.css': `/* ${file.name} */\nbody {\n  margin: 0;\n}\n`,
    '.html': `<!DOCTYPE html>\n<html lang="ru">\n<body>Вариант ${VARIANT}</body>\n</html>\n`,
    '.sh': `#!/bin/sh\necho "Вариант ${VARIANT}"\n`,
  };

  const base = templates[extension] || `Файл ${file.name}\nВариант ${VARIANT}\n`;
  return Buffer.from(base.padEnd(Math.round(file.size), ' '), 'utf8');
}

/**
 * Рекурсивно собирает все файлы директории.
 * @param {string} root
 * @returns {Promise<Array<{absolute: string, relative: string, size: number, atime: Date, mtime: Date}>>}
 */
async function walkFiles(root) {
  const result = [];

  async function walk(dir) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const stats = await fsp.stat(fullPath);
        result.push({
          absolute: fullPath,
          relative: path.relative(root, fullPath),
          size: stats.size,
          atime: stats.atime,
          mtime: stats.mtime,
        });
      }
    }
  }

  await walk(root);
  return result;
}

/**
 * Создаёт manifest.json с описанием всех файлов source_18.
 */
async function createManifest() {
  const files = await walkFiles(SOURCE_DIR);
  const totalSize = files.reduce((sum, file) => sum + file.size, 0);

  const manifest = {
    createdAt: new Date().toISOString(),
    variant: VARIANT,
    totalFiles: files.length,
    totalSizeBytes: totalSize,
    totalSize: formatSize(totalSize),
    files: files.map((file) => ({
      path: file.relative.split(path.sep).join('/'),
      extension: path.extname(file.relative).toLowerCase() || null,
      sizeBytes: file.size,
      modified: file.mtime.toISOString(),
    })),
  };

  await fsp.writeFile(
    path.join(SOURCE_DIR, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );
}

/**
 * Создаёт тестовую структуру source_18.
 */
async function createSourceStructure() {
  await fsp.rm(SOURCE_DIR, { recursive: true, force: true });
  await fsp.mkdir(SOURCE_DIR, { recursive: true });

  for (const file of rootFiles) {
    await fsp.writeFile(
      path.join(SOURCE_DIR, file.name),
      buildContent(file)
    );
  }

  for (const file of nestedFiles) {
    const dir = path.join(SOURCE_DIR, file.dir);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, file.name), buildContent(file));
  }

  await createManifest();
}

/**
 * Копирование через поток.
 */
async function copyStream(source, destination) {
  await pipeline(
    fs.createReadStream(source),
    fs.createWriteStream(destination)
  );
}

/**
 * Копирование файла чанками по 512 КБ.
 * @returns {Promise<number>} количество чанков
 */
async function copyChunked(source, destination) {
  const reader = fs.createReadStream(source, {
    highWaterMark: CHUNK_SIZE,
  });
  const handle = await fsp.open(destination, 'w');

  let chunks = 0;

  try {
    for await (const chunk of reader) {
      await handle.write(chunk);
      chunks += 1;
    }
  } finally {
    await handle.close();
  }

  return chunks;
}

/**
 * Сохраняет время изменения исходного файла у копии,
 * чтобы сравнение директорий было корректным.
 */
async function preserveTimes(source, destination) {
  const stats = await fsp.stat(source);
  await fsp.utimes(destination, stats.atime, stats.mtime);
}

/**
 * Выбирает способ копирования и возвращает его название.
 * @returns {Promise<'chunked'|'stream'|'regular'>}
 */
async function copyOneFile(source, destination, size) {
  const extension = path.extname(source).toLowerCase();
  let method;

  if (size > LARGE_FILE_SIZE) {
    // Файлы больше 1 МБ копируем чанками.
    await copyChunked(source, destination);
    method = 'chunked';
  } else if (STREAM_EXTENSIONS.has(extension)) {
    await copyStream(source, destination);
    method = 'stream';
  } else {
    // Изображения и прочие файлы — обычное копирование.
    await fsp.copyFile(source, destination);
    method = 'regular';
  }

  await preserveTimes(source, destination);
  return method;
}

/**
 * Название способа копирования для вывода.
 */
function methodLabel(method) {
  if (method === 'chunked') return 'чанками по 512 КБ';
  if (method === 'stream') return 'потоковое копирование';
  return 'обычное копирование';
}

/**
 * Копирует source_18 в backup_18 с сохранением структуры папок.
 * @returns {Promise<Object>} статистика копирования
 */
async function copyDirectory() {
  await fsp.rm(BACKUP_DIR, { recursive: true, force: true });
  await fsp.mkdir(BACKUP_DIR, { recursive: true });

  const files = await walkFiles(SOURCE_DIR);
  const stats = {
    totalFiles: files.length,
    totalBytes: 0,
    stream: 0,
    regular: 0,
    chunked: 0,
    byExtension: new Map(),
  };

  console.log(`\nОбнаружено файлов: ${files.length}`);

  let copied = 0;

  for (const file of files) {
    const destination = path.join(BACKUP_DIR, file.relative);
    await fsp.mkdir(path.dirname(destination), { recursive: true });

    const method = await copyOneFile(file.absolute, destination, file.size);

    stats.totalBytes += file.size;
    stats[method] += 1;

    const extension = path.extname(file.relative).toLowerCase() || '(без расширения)';
    const group = stats.byExtension.get(extension) || {
      count: 0,
      bytes: 0,
      methods: new Set(),
    };
    group.count += 1;
    group.bytes += file.size;
    group.methods.add(method);
    stats.byExtension.set(extension, group);

    copied += 1;
    console.log(`Прогресс копирования: ${copied}/${files.length} файлов`);
  }

  return stats;
}

/**
 * Собирает карту файлов: относительный путь -> размер и mtime.
 */
async function collectFileMap(root) {
  const files = await walkFiles(root);
  const map = new Map();

  for (const file of files) {
    map.set(file.relative, {
      size: file.size,
      mtimeMs: file.mtime.getTime(),
    });
  }

  return map;
}

/**
 * Сравнивает две директории.
 * added   — есть только в резервной копии;
 * deleted — есть только в источнике;
 * modified — размер или время изменения отличаются.
 */
function compareDirectories(sourceMap, backupMap) {
  const added = [];
  const deleted = [];
  const modified = [];
  const unchanged = [];

  for (const [relativePath, backupFile] of backupMap) {
    const sourceFile = sourceMap.get(relativePath);

    if (!sourceFile) {
      added.push(relativePath);
      continue;
    }

    const sameSize = sourceFile.size === backupFile.size;
    const sameTime =
      Math.abs(sourceFile.mtimeMs - backupFile.mtimeMs) <= 1000;

    if (sameSize && sameTime) {
      unchanged.push(relativePath);
    } else {
      modified.push({
        path: relativePath,
        sourceSize: sourceFile.size,
        backupSize: backupFile.size,
        sourceModified: new Date(sourceFile.mtimeMs).toISOString(),
        backupModified: new Date(backupFile.mtimeMs).toISOString(),
      });
    }
  }

  for (const relativePath of sourceMap.keys()) {
    if (!backupMap.has(relativePath)) {
      deleted.push(relativePath);
    }
  }

  return { added, deleted, modified, unchanged };
}

/**
 * Создаёт ZIP-архив резервной копии (сторонний модуль archiver).
 * @returns {Promise<number>} размер архива в байтах
 */
async function createZipArchive() {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(ZIP_FILE);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve(archive.pointer()));
    output.on('error', reject);
    archive.on('error', reject);

    archive.pipe(output);
    archive.directory(BACKUP_DIR, false);
    archive.finalize();
  });
}

async function main() {
  const startedAt = process.hrtime.bigint();

  // 1. Тестовая структура.
  await createSourceStructure();
  console.log(`Создана тестовая структура: ${SOURCE_DIR}`);

  // 2. Копирование с фильтрацией.
  console.log(`\nИсходная директория: ${SOURCE_DIR}`);
  console.log(`Директория назначения: ${BACKUP_DIR}`);

  const copyStats = await copyDirectory();

  console.log('\nКопирование завершено!');
  console.log('\nСтатистика:');
  console.log(`- Скопировано файлов: ${copyStats.totalFiles}`);
  console.log(`- Потоковое копирование: ${copyStats.stream} файлов`);
  console.log(`- Чанками по 512 КБ: ${copyStats.chunked} файлов`);
  console.log(`- Обычное копирование: ${copyStats.regular} файлов`);
  console.log(`- Общий размер: ${formatSize(copyStats.totalBytes)}`);

  console.log('\nФайлы по расширениям:');
  for (const [extension, group] of [...copyStats.byExtension.entries()].sort(
    (a, b) => b[1].bytes - a[1].bytes
  )) {
    const methods = [...group.methods].map(methodLabel).join(', ');
    console.log(
      `├── ${extension}: ${group.count} файлов (${formatSize(
        group.bytes
      )}) - ${methods}`
    );
  }

  // 3. Демонстрируем работу сравнения: вносим изменения в резервную копию.
  await fsp.appendFile(
    path.join(BACKUP_DIR, 'notes.txt'),
    '\nФайл изменён после копирования.\n',
    'utf8'
  );
  await fsp.writeFile(
    path.join(BACKUP_DIR, 'extra.txt'),
    'Новый файл, появившийся только в резервной копии.\n',
    'utf8'
  );
  await fsp.unlink(path.join(BACKUP_DIR, 'changelog.md'));

  const sourceMap = await collectFileMap(SOURCE_DIR);
  const backupMap = await collectFileMap(BACKUP_DIR);
  const diff = compareDirectories(sourceMap, backupMap);

  console.log('\nСравнение директорий:');
  console.log(`- Совпадают: ${diff.unchanged.length} файлов`);
  console.log(`- Изменены: ${diff.modified.length} файлов`);
  diff.modified.forEach((file) => {
    console.log(
      `    ${file.path}: размер ${file.sourceSize} -> ${file.backupSize} байт`
    );
  });
  console.log(`- Добавлены: ${diff.added.length} файлов`);
  diff.added.forEach((file) => console.log(`    ${file}`));
  console.log(`- Удалены: ${diff.deleted.length} файлов`);
  diff.deleted.forEach((file) => console.log(`    ${file}`));

  const reportLines = [
    'Синхронизация директорий',
    `Источник: ${SOURCE_DIR}`,
    `Резервная копия: ${BACKUP_DIR}`,
    `Дата: ${new Date().toISOString()}`,
    '',
    `Совпадают: ${diff.unchanged.length}`,
    `Изменены: ${diff.modified.length}`,
    ...diff.modified.map(
      (file) =>
        `  - ${file.path} (размер ${file.sourceSize} -> ${file.backupSize} байт)`
    ),
    `Добавлены: ${diff.added.length}`,
    ...diff.added.map((file) => `  - ${file}`),
    `Удалены: ${diff.deleted.length}`,
    ...diff.deleted.map((file) => `  - ${file}`),
    '',
  ];

  await fsp.writeFile(REPORT_FILE, `${reportLines.join('\n')}\n`, 'utf8');
  console.log(`\nОтчёт сохранён: ${REPORT_FILE}`);

  // 4. ZIP-архив (варианты 16-20).
  const zipSize = await createZipArchive();
  console.log(`ZIP-архив создан: ${ZIP_FILE} (${formatSize(zipSize)})`);

  const elapsedSeconds =
    Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
  console.log(`\nВремя выполнения: ${elapsedSeconds.toFixed(2)} сек`);
}

main().catch((error) => {
  console.error('Ошибка копирования и синхронизации:', error.message);
  process.exitCode = 1;
});
