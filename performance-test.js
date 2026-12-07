const fs = require('fs');
const path = require('path');

const fsp = fs.promises;

const DIR = path.join(__dirname, 'benchmark-data');
const COUNT = 200;
const CONTENT = 'x'.repeat(1024); // 1 КБ на файл

const items = Array.from({ length: COUNT }, (_, i) => i);

function filePath(index) {
  return path.join(DIR, `file-${index}.txt`);
}

function elapsedMs(start) {
  return Number(process.hrtime.bigint() - start) / 1e6;
}

function formatMs(ms) {
  return `${ms.toFixed(2)} мс`;
}

/**
 * Последовательный запуск асинхронных операций через колбэки.
 */
function series(list, iterator, done) {
  let index = 0;

  function next(err) {
    if (err) {
      done(err);
      return;
    }
    if (index >= list.length) {
      done(null);
      return;
    }
    const item = list[index];
    index += 1;
    iterator(item, next);
  }

  next();
}

function prepareDir() {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });
}

function cleanupDir() {
  fs.rmSync(DIR, { recursive: true, force: true });
}

/**
 * Синхронные операции.
 */
function runSync() {
  prepareDir();

  let start = process.hrtime.bigint();
  for (const i of items) {
    fs.writeFileSync(filePath(i), CONTENT, 'utf8');
  }
  const write = elapsedMs(start);

  start = process.hrtime.bigint();
  for (const i of items) {
    fs.readFileSync(filePath(i), 'utf8');
  }
  const read = elapsedMs(start);

  start = process.hrtime.bigint();
  for (const i of items) {
    fs.unlinkSync(filePath(i));
  }
  const remove = elapsedMs(start);

  return { write, read, remove };
}

/**
 * Асинхронные операции на колбэках (последовательно).
 */
function runCallbacks() {
  prepareDir();

  return new Promise((resolve, reject) => {
    const result = {};
    let start = process.hrtime.bigint();

    series(
      items,
      (i, next) => fs.writeFile(filePath(i), CONTENT, 'utf8', next),
      (err) => {
        if (err) {
          reject(err);
          return;
        }
        result.write = elapsedMs(start);
        start = process.hrtime.bigint();

        series(
          items,
          (i, next) => fs.readFile(filePath(i), 'utf8', next),
          (err) => {
            if (err) {
              reject(err);
              return;
            }
            result.read = elapsedMs(start);
            start = process.hrtime.bigint();

            series(
              items,
              (i, next) => fs.unlink(filePath(i), next),
              (err) => {
                if (err) {
                  reject(err);
                  return;
                }
                result.remove = elapsedMs(start);
                resolve(result);
              }
            );
          }
        );
      }
    );
  });
}

/**
 * Асинхронные операции на промисах (последовательно, await).
 */
async function runPromises() {
  prepareDir();

  let start = process.hrtime.bigint();
  for (const i of items) {
    await fsp.writeFile(filePath(i), CONTENT, 'utf8');
  }
  const write = elapsedMs(start);

  start = process.hrtime.bigint();
  for (const i of items) {
    await fsp.readFile(filePath(i), 'utf8');
  }
  const read = elapsedMs(start);

  start = process.hrtime.bigint();
  for (const i of items) {
    await fsp.unlink(filePath(i));
  }
  const remove = elapsedMs(start);

  return { write, read, remove };
}

function total(result) {
  return result.write + result.read + result.remove;
}

function printRow(name, sync, callbacks, promises) {
  console.log(
    `${name.padEnd(22)} ${formatMs(sync).padStart(11)} ` +
      `${formatMs(callbacks).padStart(11)} ${formatMs(promises).padStart(11)}`
  );
}

async function main() {
  console.log(`=== СРАВНЕНИЕ ПРОИЗВОДИТЕЛЬНОСТИ (${COUNT} файлов по 1 КБ) ===\n`);

  const sync = runSync();
  const callbacks = await runCallbacks();
  const promises = await runPromises();

  console.log(
    'Операция'.padEnd(22) +
      'Синхронно'.padStart(12) +
      'Колбэки'.padStart(12) +
      'Промисы'.padStart(12)
  );
  console.log('-'.repeat(58));

  printRow('Запись', sync.write, callbacks.write, promises.write);
  printRow('Чтение', sync.read, callbacks.read, promises.read);
  printRow('Удаление', sync.remove, callbacks.remove, promises.remove);
  console.log('-'.repeat(58));
  printRow(
    'Итого',
    total(sync),
    total(callbacks),
    total(promises)
  );

  const syncTotal = total(sync);
  const callbackTotal = total(callbacks);
  const promiseTotal = total(promises);

  console.log('\nВыводы:');
  console.log(
    `- Колбэки медленнее синхронного варианта в ${(
      callbackTotal / syncTotal
    ).toFixed(2)} раза (накладные расходы на цикл событий).`
  );
  console.log(
    `- Промисы медленнее синхронного варианта в ${(
      promiseTotal / syncTotal
    ).toFixed(2)} раза.`
  );
  console.log(
    `- Промисы и колбэки дают сопоставимую скорость: разница ${(
      Math.abs(promiseTotal - callbackTotal)
    ).toFixed(2)} мс.`
  );
  console.log(
    '- Синхронные операции быстрее, но блокируют event loop: пока идёт ' +
      'работа, сервер не может обрабатывать другие запросы.'
  );
  console.log(
    '- Асинхронные варианты не блокируют цикл событий, поэтому для ' +
      'ввода-вывода в реальных приложениях они предпочтительнее.'
  );

  cleanupDir();
}

main().catch((error) => {
  console.error('Ошибка бенчмарка:', error);
  cleanupDir();
  process.exitCode = 1;
});
