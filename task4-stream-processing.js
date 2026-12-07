/**
 * Лабораторная работа №14. Задание 4.
 * Потоковая обработка большого текстового файла.
 *
 * 1. При отсутствии генерирует data_18.txt на 100 000 строк.
 * 2. Читает файл потоком с буфером 64 КБ (файл не загружается целиком).
 * 3. Считает сумму, среднее, минимум, максимум и количество строк.
 * 4. Вариант 18 (16-20): дополнительно вычисляет медиану.
 * 5. Сохраняет результаты в processed_18.txt и показывает прогресс.
 */

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const readline = require('readline');
const { once } = require('events');

const VARIANT = 18;
const DATA_FILE = `data_${VARIANT}.txt`;
const PROCESSED_FILE = `processed_${VARIANT}.txt`;

const TOTAL_LINES = 100_000;
const READ_BUFFER_SIZE = 64 * 1024; // 64 КБ
const PROGRESS_STEP = 10; // каждые 10%

/**
 * Форматирует размер в МБ.
 * @param {number} bytes
 * @returns {string}
 */
function formatSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

/**
 * Случайное целое число в диапазоне [min, max].
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Генерирует файл с заданным количеством строк, если его ещё нет.
 */
async function generateFileIfNeeded() {
  try {
    await fsp.access(DATA_FILE);
    console.log(`Файл уже существует: ${DATA_FILE}`);
    return;
  } catch {
    // Файла нет — генерируем.
  }

  console.log(`Генерация файла ${DATA_FILE} (${TOTAL_LINES} строк)...`);

  const stream = fs.createWriteStream(DATA_FILE, { encoding: 'utf8' });

  for (let lineNumber = 1; lineNumber <= TOTAL_LINES; lineNumber += 1) {
    const line = `${lineNumber}, ${randomInt(1, 1000)}, Вариант ${VARIANT}\n`;

    if (!stream.write(line)) {
      // Ждём, пока буфер потока освободится (backpressure).
      await once(stream, 'drain');
    }
  }

  stream.end();
  await once(stream, 'finish');

  console.log(`Файл создан: ${DATA_FILE}`);
}

/**
 * Обрабатывает файл потоком и возвращает статистику.
 * @param {number} totalBytes
 * @returns {Promise<Object>}
 */
async function processFile(totalBytes) {
  const input = fs.createReadStream(DATA_FILE, {
    encoding: 'utf8',
    highWaterMark: READ_BUFFER_SIZE,
  });

  const rl = readline.createInterface({
    input,
    crlfDelay: Infinity,
  });

  let count = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let lastProgress = 0;
  const numbers = [];

  for await (const line of rl) {
    const parts = line.split(',').map((part) => part.trim());
    const value = Number(parts[1]);

    if (Number.isFinite(value)) {
      count += 1;
      sum += value;
      min = Math.min(min, value);
      max = Math.max(max, value);
      numbers.push(value);
    }

    // Прогресс считаем по реально прочитанным байтам.
    // 100% выводим после цикла, когда известно точное число строк.
    const percent = Math.min(
      99,
      Math.floor((input.bytesRead / totalBytes) * 100)
    );

    while (lastProgress + PROGRESS_STEP <= percent) {
      lastProgress += PROGRESS_STEP;
      console.log(
        `Прогресс: ${lastProgress}% (${count.toLocaleString(
          'ru-RU'
        )} строк обработано)`
      );
    }
  }

  if (lastProgress < 100) {
    console.log(
      `Прогресс: 100% (${count.toLocaleString('ru-RU')} строк обработано)`
    );
  }

  // Медиана (дополнительное условие вариантов 16-20).
  numbers.sort((a, b) => a - b);
  let median = 0;
  if (numbers.length > 0) {
    const middle = Math.floor(numbers.length / 2);
    median =
      numbers.length % 2 === 0
        ? (numbers[middle - 1] + numbers[middle]) / 2
        : numbers[middle];
  }

  return {
    count,
    sum,
    average: count > 0 ? sum / count : 0,
    min: count > 0 ? min : 0,
    max: count > 0 ? max : 0,
    median,
  };
}

async function main() {
  const startedAt = process.hrtime.bigint();

  await generateFileIfNeeded();

  const stats = await fsp.stat(DATA_FILE);

  console.log(`\nОбработка файла: ${DATA_FILE}`);
  console.log(`Размер файла: ${formatSize(stats.size)}\n`);

  const result = await processFile(stats.size);

  const elapsedSeconds =
    Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;

  console.log('\nОбработка завершена!');
  console.log('\nРезультаты:');
  console.log(`- Всего строк: ${result.count.toLocaleString('ru-RU')}`);
  console.log(`- Сумма чисел: ${result.sum.toLocaleString('ru-RU')}`);
  console.log(`- Среднее значение: ${result.average.toFixed(2)}`);
  console.log(`- Максимальное число: ${result.max}`);
  console.log(`- Минимальное число: ${result.min}`);
  console.log(`- Медиана: ${result.median.toFixed(2)}`);

  const report = [
    `Обработка файла: ${DATA_FILE}`,
    `Размер файла: ${formatSize(stats.size)}`,
    '',
    'Результаты:',
    `- Всего строк: ${result.count}`,
    `- Сумма чисел: ${result.sum}`,
    `- Среднее значение: ${result.average.toFixed(2)}`,
    `- Максимальное число: ${result.max}`,
    `- Минимальное число: ${result.min}`,
    `- Медиана: ${result.median.toFixed(2)}`,
    '',
    `Время выполнения: ${elapsedSeconds.toFixed(2)} сек`,
    '',
  ].join('\n');

  await fsp.writeFile(PROCESSED_FILE, report, 'utf8');

  console.log(`\nРезультаты сохранены в: ${PROCESSED_FILE}`);
  console.log(`Время выполнения: ${elapsedSeconds.toFixed(2)} сек`);
}

main().catch((error) => {
  console.error('Ошибка обработки файла:', error.message);
  process.exitCode = 1;
});
