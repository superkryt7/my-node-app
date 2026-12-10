'use strict';

/**
 * Задание 4. Собственные Transform-потоки и объектный режим.
 *
 * UpperCaseTransform приводит строки к верхнему регистру и добавляет
 * префикс группы; JsonParserTransform разбирает JSON-строки в объекты;
 * FilterTransform фильтрует объекты. Отдельно показаны objectMode и
 * асинхронные итераторы.
 */

const { Readable, Transform, Writable, pipeline } = require('stream');
const { GROUP, OTHER_GROUP } = require('../lib/common');

/** Добавляет префикс группы и переводит строку в верхний регистр. */
class UpperCaseTransform extends Transform {
  constructor(options = {}) {
    super(options);
    this.prefix = options.prefix === undefined ? `[${GROUP}]` : options.prefix;
  }

  _transform(chunk, encoding, callback) {
    const text = chunk.toString().toUpperCase();
    callback(null, `${this.prefix} ${text}`);
  }
}

/** Разбирает по одной JSON-строке в объект (objectMode на выходе). */
class JsonParserTransform extends Transform {
  constructor(options = {}) {
    super({ readableObjectMode: true, ...options });
    this.parsed = 0;
    this.failed = 0;
  }

  _transform(chunk, encoding, callback) {
    const text = chunk.toString().trim();
    if (!text) {
      callback();
      return;
    }
    try {
      const value = JSON.parse(text);
      this.parsed += 1;
      this.push(value);
      callback();
    } catch (error) {
      this.failed += 1;
      callback(error);
    }
  }
}

/** Фильтрует объекты по предикату. */
class FilterTransform extends Transform {
  constructor(predicate, options = {}) {
    super({ objectMode: true, ...options });
    this.predicate = predicate || (() => true);
    this.kept = 0;
    this.removed = 0;
  }

  _transform(object, encoding, callback) {
    if (this.predicate(object)) {
      this.kept += 1;
      this.push(object);
    } else {
      this.removed += 1;
    }
    callback();
  }
}

/** Приёмник объектов в объектном режиме. */
class ObjectWritable extends Writable {
  constructor(options = {}) {
    super({ objectMode: true, ...options });
    this.objects = [];
    this.onObject = options.onObject || null;
  }

  _write(object, encoding, callback) {
    this.objects.push(object);
    if (this.onObject) this.onObject(object, this);
    callback();
  }
}

/** Собирает все чанки потока в массив строк. */
function collect(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk.toString() : chunk));
    stream.on('end', () => resolve(chunks));
    stream.on('error', reject);
  });
}

/** Форматирует объект в стиле примера методички. */
function formatObject(object) {
  const fields = Object.entries(object)
    .map(([key, value]) => {
      const text = typeof value === 'string' ? `"${value}"` : String(value);
      return `${key}: ${text}`;
    })
    .join(', ');
  return `{ ${fields} }`;
}

/** Прогоняет строку через Transform и возвращает результат. */
async function transformString(transform, text) {
  const output = [];
  await new Promise((resolve, reject) => {
    Readable.from([text])
      .pipe(transform)
      .on('data', (chunk) => output.push(chunk.toString()))
      .on('end', resolve)
      .on('error', reject);
  });
  return output.join('');
}

/** Демонстрация UpperCaseTransform. */
async function runUpperCase(log = console.log) {
  log('=== Демонстрация Transform-потока ===');
  const inputs = ['группа ббмо-01-23', 'студент иванов'];
  const results = [];

  for (const input of inputs) {
    const output = await transformString(new UpperCaseTransform(), input);
    results.push({ input, output });
    log(`Вход: "${input}"`);
    log(`Выход: "${output}"`);
  }

  return results;
}

/** Демонстрация JsonParserTransform и FilterTransform. */
async function runTransformChain(log = console.log) {
  const lines = [
    { id: 1, name: 'Иван', group: GROUP },
    { id: 2, name: 'Мария', group: OTHER_GROUP },
    { id: 3, name: 'Петр', group: GROUP },
    { id: 4, name: 'Анна', group: OTHER_GROUP },
    { id: 5, name: 'Олег', group: GROUP },
    { id: 6, name: 'Ирина', group: GROUP },
    { id: 7, name: 'Дмитрий', group: OTHER_GROUP },
    { id: 8, name: 'Елена', group: GROUP },
    { id: 9, name: 'Сергей', group: GROUP },
    { id: 10, name: 'Татьяна', group: GROUP },
  ].map((item) => JSON.stringify(item));

  log('=== Цепочка Transform ===');
  log('Читаем → JsonParser → Filter → Записываем');

  const parser = new JsonParserTransform();
  const filter = new FilterTransform((student) => student.group === GROUP);
  const sink = new ObjectWritable({
    onObject: (object) => log(`[OBJECT] ${formatObject(object)}`),
  });

  await new Promise((resolve, reject) => {
    pipeline(Readable.from(lines), parser, filter, sink, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });

  log(
    `✔ Обработано ${lines.length} строк, отфильтровано ${filter.removed}, ` +
      `осталось ${filter.kept}`,
  );

  return { total: lines.length, removed: filter.removed, kept: filter.kept };
}

/** Демонстрация objectMode: поток генерирует и принимает объекты. */
async function runObjectMode(log = console.log) {
  const students = [
    { id: 1, name: 'Иван', group: GROUP },
    { id: 2, name: 'Мария', group: OTHER_GROUP },
    { id: 3, name: 'Петр', group: GROUP },
  ];

  log('=== Демонстрация Object Mode ===');
  for (const student of students) {
    log(`[OBJECT] ${formatObject(student)}`);
  }

  const filter = new FilterTransform((student) => student.group === GROUP);
  const sink = new ObjectWritable();
  await new Promise((resolve, reject) => {
    pipeline(Readable.from(students, { objectMode: true }), filter, sink, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });

  log(`После фильтрации (только ${GROUP}):`);
  for (const student of sink.objects) {
    log(`[OBJECT] ${formatObject(student)}`);
  }

  return sink.objects.slice();
}

/** Демонстрация асинхронного итератора. */
async function runAsyncIterator(log = console.log) {
  log('=== Демонстрация async iterator ===');
  const stream = Readable.from(['Данные 1', 'Данные 2', 'Данные 3']);
  const received = [];

  for await (const chunk of stream) {
    received.push(String(chunk));
    log(`[ASYNC] Получен чанк ${received.length}: "${chunk}"`);
  }
  log('[ASYNC] Поток завершён');
  log('Сравнение: for await — императивная обработка, pipe() — декларативная.');

  return received;
}

/** Запускает все демонстрации задания 4. */
async function run({ silent = false } = {}) {
  const log = silent ? () => {} : (line) => console.log(line);
  const upperCase = await runUpperCase(log);
  const objects = await runObjectMode(log);
  const asyncChunks = await runAsyncIterator(log);
  const chain = await runTransformChain(log);
  return { upperCase, objects, asyncChunks, chain };
}

module.exports = {
  UpperCaseTransform,
  JsonParserTransform,
  FilterTransform,
  ObjectWritable,
  collect,
  formatObject,
  transformString,
  runUpperCase,
  runObjectMode,
  runAsyncIterator,
  runTransformChain,
  run,
};

if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
