'use strict';

/**
 * Задание 3. Соединение потоков через pipe() и pipeline().
 *
 * Демонстрируется разница: при ошибке источника pipe() оставляет целевой
 * поток открытым, а pipeline() автоматически закрывает все потоки.
 */

const fs = require('fs');
const path = require('path');
const { Transform, pipeline } = require('stream');
const { formatBytes, timestamp } = require('../lib/common');

const dataDir = path.join(__dirname, 'data');

/** Создаёт каталог данных. */
function ensureDataDir(dir = dataDir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Создаёт input.txt ровно заданного размера. */
function createInputFile(file = path.join(dataDir, 'input.txt'), size = 1024) {
  ensureDataDir(path.dirname(file));
  const lines = [
    'Лабораторная работа №21. Потоки в Node.js.',
    'Группа: ББМО-01-23. Студент: Супринович Владислав Вадимович.',
    'pipe() передаёт данные, pipeline() дополнительно управляет ошибками.',
  ];
  let text = '';
  while (Buffer.byteLength(text, 'utf8') < size) {
    text += `${lines.join('\n')}\n`;
  }
  const buffer = Buffer.from(text, 'utf8').subarray(0, size);
  fs.writeFileSync(file, buffer);
  return buffer.length;
}

/** Верхний регистр для цепочки потоков. */
class UpperCaseTransform extends Transform {
  _transform(chunk, encoding, callback) {
    callback(null, chunk.toString().toUpperCase());
  }
}

/** Обратный порядок символов в каждом чанке. */
class ReverseTransform extends Transform {
  _transform(chunk, encoding, callback) {
    callback(null, Array.from(chunk.toString()).reverse().join(''));
  }
}

/** Копирование через pipe(). */
function pipeCopy(src, dest) {
  return new Promise((resolve, reject) => {
    const source = fs.createReadStream(src);
    const target = fs.createWriteStream(dest);
    source.on('error', reject);
    target.on('error', reject);
    target.on('finish', () => resolve(fs.statSync(dest).size));
    source.pipe(target);
  });
}

/** Копирование через pipeline(). */
function pipelineCopy(src, dest) {
  return new Promise((resolve, reject) => {
    pipeline(
      fs.createReadStream(src),
      fs.createWriteStream(dest),
      (error) => (error ? reject(error) : resolve(fs.statSync(dest).size)),
    );
  });
}

/**
 * Копирование через pipe() с отсутствующим источником.
 * Возвращает состояние целевого потока до ручной очистки.
 */
function pipeError(src, dest) {
  return new Promise((resolve) => {
    const source = fs.createReadStream(src);
    const target = fs.createWriteStream(dest);
    source.on('error', (error) => {
      resolve({
        error,
        targetClosed: target.closed,
        targetDestroyed: target.destroyed,
        writableEnded: target.writableEnded,
        target,
      });
    });
    source.pipe(target);
  });
}

/** Копирование через pipeline() с отсутствующим источником. */
function pipelineError(src, dest) {
  return new Promise((resolve) => {
    const source = fs.createReadStream(src);
    const target = fs.createWriteStream(dest);
    pipeline(source, target, (error) => {
      resolve({
        error,
        sourceClosed: source.closed,
        targetClosed: target.closed,
      });
    });
  });
}

/** Цепочка source → uppercase → reverse → destination. */
function chainCopy(src, dest) {
  return new Promise((resolve, reject) => {
    pipeline(
      fs.createReadStream(src),
      new UpperCaseTransform(),
      new ReverseTransform(),
      fs.createWriteStream(dest),
      (error) => (error ? reject(error) : resolve(fs.statSync(dest).size)),
    );
  });
}

/** Короткое сообщение об ошибке без пути к файлу. */
function shortError(error) {
  return String(error.message).replace(/,.*$/, '');
}

/** Запускает демонстрацию задания 3. */
async function run({ dir = dataDir, silent = false } = {}) {
  ensureDataDir(dir);
  const log = silent ? () => {} : (line) => console.log(line);
  const input = path.join(dir, 'input.txt');
  const size = createInputFile(input, 1024);

  log('=== Демонстрация pipe() ===');
  log(`Чтение: ${path.basename(input)}`);
  log('Запись: output-pipe.txt');
  const pipeSize = await pipeCopy(input, path.join(dir, 'output-pipe.txt'));
  log('✔ Копирование завершено');
  log(`Размер: ${pipeSize} байт`);

  log('=== Демонстрация pipe() с ошибкой ===');
  const missing = path.join(dir, 'missing.txt');
  log(`Чтение: ${path.basename(missing)}`);
  const leak = await pipeError(missing, path.join(dir, 'output-leak.txt'));
  log(`✖ Ошибка: ${shortError(leak.error)}`);
  if (!leak.targetClosed && !leak.writableEnded) {
    log('⚠ Внимание: pipe() не закрыл целевой поток!');
    log('⚠ Возможна утечка памяти.');
  }
  leak.target.destroy();
  fs.rmSync(path.join(dir, 'output-leak.txt'), { force: true });

  log('=== Демонстрация pipeline() ===');
  log(`Чтение: ${path.basename(input)}`);
  log('Запись: output-pipeline.txt');
  const pipelineSize = await pipelineCopy(input, path.join(dir, 'output-pipeline.txt'));
  log('✔ Копирование завершено');
  log(`Размер: ${pipelineSize} байт`);

  log('=== Демонстрация pipeline() с ошибкой ===');
  log(`Чтение: ${path.basename(missing)}`);
  const safe = await pipelineError(missing, path.join(dir, 'output-safe.txt'));
  log(`✖ Ошибка: ${shortError(safe.error)}`);
  if (safe.sourceClosed && safe.targetClosed) {
    log('✔ Все потоки автоматически закрыты');
    log('✔ Утечек нет');
  }
  fs.rmSync(path.join(dir, 'output-safe.txt'), { force: true });

  log('=== Цепочка потоков ===');
  log('input.txt → uppercase → reverse → output-chain.txt');
  const chainSize = await chainCopy(input, path.join(dir, 'output-chain.txt'));
  log('✔ Обработка завершена');
  log(`Размер: ${chainSize} байт`);

  const same = compareFiles(input, path.join(dir, 'output-pipe.txt')) &&
    compareFiles(input, path.join(dir, 'output-pipeline.txt'));
  log(
    `✔ Содержимое совпадает: pipe=${same ? 'да' : 'нет'}, ` +
      `pipeline=${compareFiles(input, path.join(dir, 'output-pipeline.txt')) ? 'да' : 'нет'}`,
  );
  log(`[${timestamp()}] Готово. Исходный файл: ${formatBytes(size)}`);

  return {
    size,
    pipeSize,
    pipelineSize,
    chainSize,
    same,
  };
}


/** Сравнивает два файла побайтово. */
function compareFiles(left, right) {
  return fs.readFileSync(left).equals(fs.readFileSync(right));
}

module.exports = {
  dataDir,
  ensureDataDir,
  createInputFile,
  UpperCaseTransform,
  ReverseTransform,
  pipeCopy,
  pipelineCopy,
  pipeError,
  pipelineError,
  chainCopy,
  compareFiles,
  run,
};

if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
