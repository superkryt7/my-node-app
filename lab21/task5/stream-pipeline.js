'use strict';

/**
 * Задание 5. Полноценный конвейер обработки данных.
 *
 * Readable генерирует студентов порциями, четыре Transform-потока
 * проверяют, обогащают, фильтруют и форматируют данные, Writable пишет CSV.
 * Дополнительно показаны backpressure, мониторинг, отмена по таймауту
 * и альтернативная обработка через асинхронный итератор.
 */

const fs = require('fs');
const path = require('path');
const { Readable, Transform, Writable, pipeline } = require('stream');
const { once } = require('events');
const {
  GROUP,
  OTHER_GROUP,
  GROUP_NUMBER,
  timestamp,
  formatBytes,
  formatElapsed,
  progressBar,
  csvEscape,
  createRandom,
  round1,
  sleep,
} = require('../lib/common');

const NAMES = [
  'Иван Иванов',
  'Мария Петрова',
  'Петр Сидоров',
  'Анна Смирнова',
  'Олег Кузнецов',
  'Ирина Волкова',
  'Дмитрий Соколов',
  'Елена Морозова',
  'Сергей Новиков',
  'Татьяна Федорова',
];

const DEFAULT_COUNT = 10000;
const DEFAULT_BATCH_SIZE = 100;
const DEFAULT_HIGH_WATER_MARK = 64;

/** Проверяет корректность записи студента. */
function validateStudent(student) {
  if (!student || typeof student !== 'object') return 'запись не является объектом';
  if (!Number.isInteger(student.id) || student.id <= 0) return 'некорректный id';
  if (typeof student.name !== 'string' || student.name.trim() === '') {
    return 'отсутствует name';
  }
  if (![GROUP, OTHER_GROUP].includes(student.group)) return 'некорректная группа';
  if (!Number.isInteger(student.course) || student.course < 1 || student.course > 4) {
    return 'некорректный course';
  }
  if (typeof student.grade !== 'number' || student.grade < 2 || student.grade > 5) {
    return 'некорректный grade';
  }
  return null;
}

/**
 * Readable-поток студентов. Данные генерируются порциями по batchSize.
 * Каждый 777-й студент приходит без имени, каждый 1999-й — с плохой оценкой.
 */
function createStudentSource(options = {}) {
  const count = options.count === undefined ? DEFAULT_COUNT : options.count;
  const batchSize = options.batchSize || DEFAULT_BATCH_SIZE;
  const random = createRandom(options.seed === undefined ? Number(GROUP_NUMBER) : options.seed);
  let produced = 0;

  const stream = new Readable({
    objectMode: true,
    read() {
      const batch = [];
      for (let index = 0; index < batchSize && produced < count; index += 1) {
        const id = produced + 1;
        const grade = round1(2.5 + random() * 2.5);
        batch.push({
          id,
          name: id % 777 === 0 ? '' : NAMES[(id * 7) % NAMES.length],
          group: id % 5 === 0 ? OTHER_GROUP : GROUP,
          course: 1 + (id % 4),
          grade: id % 1999 === 0 ? 'n/a' : grade,
        });
        produced += 1;
      }
      if (batch.length === 0) {
        this.push(null);
        return;
      }
      for (const student of batch) this.push(student);
    },
  });

  Object.defineProperty(stream, 'produced', { get: () => produced });
  return stream;
}

/** Проверяет данные и отбрасывает некорректные записи. */
class ValidateTransform extends Transform {
  constructor(options = {}) {
    super({ objectMode: true, highWaterMark: options.highWaterMark || DEFAULT_HIGH_WATER_MARK });
    this.valid = 0;
    this.errors = 0;
    this.onInvalid = options.onInvalid || null;
  }

  _transform(student, encoding, callback) {
    const problem = validateStudent(student);
    if (problem) {
      this.errors += 1;
      if (this.onInvalid) this.onInvalid(student, problem);
      callback();
      return;
    }
    this.valid += 1;
    this.push(student);
    callback();
  }
}

/** Добавляет вычисляемое поле averageGrade. */
class EnrichTransform extends Transform {
  constructor(options = {}) {
    super({ objectMode: true, highWaterMark: options.highWaterMark || DEFAULT_HIGH_WATER_MARK });
    this.enriched = 0;
  }

  _transform(student, encoding, callback) {
    this.enriched += 1;
    this.push({
      ...student,
      averageGrade: round1((student.grade + 4) / 2),
    });
    callback();
  }
}

/** Оставляет студентов с оценкой выше 3. */
class GradeFilterTransform extends Transform {
  constructor(options = {}) {
    super({ objectMode: true, highWaterMark: options.highWaterMark || DEFAULT_HIGH_WATER_MARK });
    this.kept = 0;
    this.removed = 0;
    this.minGrade = options.minGrade === undefined ? 3 : options.minGrade;
  }

  _transform(student, encoding, callback) {
    if (student.grade > this.minGrade) {
      this.kept += 1;
      this.push(student);
    } else {
      this.removed += 1;
    }
    callback();
  }
}

/** Преобразует объект в строку CSV. */
class FormatTransform extends Transform {
  constructor(options = {}) {
    super({
      writableObjectMode: true,
      highWaterMark: options.highWaterMark || DEFAULT_HIGH_WATER_MARK,
    });
  }

  _transform(student, encoding, callback) {
    const row = [
      student.id,
      csvEscape(student.name),
      csvEscape(student.group),
      student.course,
      student.grade,
      student.averageGrade,
    ].join(',');
    callback(null, `${row}\n`);
  }
}

/** Считает прошедшие записи и сообщает о прогрессе. */
class ProgressTransform extends Transform {
  constructor(onProgress, options = {}) {
    super({ objectMode: true, highWaterMark: options.highWaterMark || DEFAULT_HIGH_WATER_MARK });
    this.onProgress = onProgress || null;
    this.processed = 0;
  }

  _transform(student, encoding, callback) {
    this.processed += 1;
    if (this.onProgress) this.onProgress(this.processed);
    callback(null, student);
  }
}

/** Writable-поток, который пишет CSV и сообщает о прогрессе. */
class CsvWritable extends Writable {
  constructor(options = {}) {
    super({ highWaterMark: options.highWaterMark || 256 });
    this.file = options.file;
    this.total = options.total || 0;
    this.delayMs = options.delayMs || 0;
    this.written = 0;
    this.onProgress = options.onProgress || null;
    this.overflowAt = null;
    this.overflows = 0;
    this.fd = null;
    this.headerWritten = false;
  }

  _construct(callback) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    try {
      this.fd = fs.openSync(this.file, 'w');
      fs.writeSync(this.fd, 'id,name,group,course,grade,averageGrade\n');
      this.headerWritten = true;
      callback();
    } catch (error) {
      callback(error);
    }
  }

  write(chunk, encoding, callback) {
    const accepted = super.write(chunk, encoding, callback);
    if (!accepted) {
      this.overflows += 1;
      if (this.overflowAt === null) this.overflowAt = this.written + 1;
    }
    return accepted;
  }

  _write(chunk, encoding, callback) {
    const write = () => {
      try {
        fs.writeSync(this.fd, chunk);
        this.written += 1;
        if (this.onProgress) this.onProgress(this.written, this.total);
        callback();
      } catch (error) {
        callback(error);
      }
    };

    if (this.delayMs > 0) {
      setTimeout(write, this.delayMs);
    } else {
      write();
    }
  }

  _final(callback) {
    try {
      if (this.fd !== null) fs.closeSync(this.fd);
      this.fd = null;
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

/** Создаёт журнал ошибок валидации. */
function createErrorLogger(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '', 'utf8');
  return (student, problem) => {
    const id = student && student.id !== undefined ? student.id : '?';
    const line = `[${timestamp()}] [${GROUP}] Ошибка валидации: id=${id}, ${problem}`;
    fs.appendFileSync(file, `${line}\n`, 'utf8');
  };
}

/** Печатает строку прогресса на заданных рубежах. */
function makeProgressReporter(total, log, startedAt) {
  const milestones = [0.4, 0.8, 1];
  let next = 0;
  return (written) => {
    const ratio = total === 0 ? 1 : written / total;
    if (next < milestones.length && ratio + 1e-9 >= milestones[next]) {
      const elapsed = Math.max(1, Date.now() - startedAt);
      const speed = Math.round((written / elapsed) * 1000);
      log(
        `[PROGRESS] ${progressBar(ratio * 100)} | ` +
          `${written}/${total} | ${speed} записей/сек`,
      );
      next += 1;
    }
  };
}

/**
 * Запускает конвейер.
 *
 * @returns {Promise<object>} метрики выполнения
 */
function runPipeline(options = {}) {
  const count = options.count === undefined ? DEFAULT_COUNT : options.count;
  const dir = options.dir || __dirname;
  const csvPath = options.csvPath || path.join(dir, 'students.csv');
  const errorLogPath = options.errorLogPath || path.join(dir, 'errors.log');
  const timeoutMs = options.timeoutMs === undefined ? 10000 : options.timeoutMs;
  const log = options.silent ? () => {} : (line) => console.log(line);
  const startedAt = Date.now();

  const onInvalid = createErrorLogger(errorLogPath);
  const source = createStudentSource({ count, batchSize: options.batchSize });
  const progress = new ProgressTransform(makeProgressReporter(count, log, startedAt));
  const validate = new ValidateTransform({ onInvalid });
  const enrich = new EnrichTransform();
  const filter = new GradeFilterTransform();
  const format = new FormatTransform();
  const sink = new CsvWritable({
    file: csvPath,
    total: count,
    delayMs: options.delayMs || 0,
  });

  const streams = [source, progress, validate, enrich, filter, format, sink];
  const timer = timeoutMs > 0
    ? setTimeout(() => {
      const timeoutError = new Error('TimeoutError');
      timeoutError.code = 'ABORT_ERR';
      for (const stream of streams) stream.destroy(timeoutError);
    }, timeoutMs)
    : null;

  if (!options.silent) {
    log(`=== Конвейер обработки данных (группа ${GROUP}) ===`);
    log(`Источник: ${count} студентов`);
    log('Фильтр: оценка > 3');
  }

  return new Promise((resolve) => {
    for (const stream of streams) {
      stream.on('error', () => {});
    }

    pipeline(source, progress, validate, enrich, filter, format, sink, (error) => {
      if (timer) clearTimeout(timer);
      const elapsedMs = Math.max(1, Date.now() - startedAt);
      const aborted = Boolean(error && (error.name === 'AbortError' || error.code === 'ABORT_ERR'));

      if (error && !aborted) {
        log(`✖ Ошибка конвейера: ${error.message}`);
      }

      const metrics = {
        aborted,
        error: aborted ? null : error || null,
        generated: source.produced,
        validated: validate.valid,
        enriched: enrich.enriched,
        filtered: filter.removed,
        written: sink.written,
        errors: validate.errors,
        elapsedMs,
        speed: Math.round((sink.written / elapsedMs) * 1000),
        csvPath,
        errorLogPath,
        closed: streams.every((stream) => stream.destroyed),
      };

      if (!options.silent && metrics.written > 0) {
        const size = fs.existsSync(csvPath) ? fs.statSync(csvPath).size : 0;
        log('=== Результаты ===');
        log(`Всего сгенерировано: ${metrics.generated}`);
        log(`Прошло валидацию: ${metrics.validated}`);
        log(`Обогащено: ${metrics.enriched}`);
        log(`Отфильтровано: ${metrics.filtered} (оценка <= 3)`);
        log(`Записано в CSV: ${metrics.written}`);
        log(`Ошибок: ${metrics.errors}`);
        log(`Время выполнения: ${formatElapsed(metrics.elapsedMs)}`);
        log(`Средняя скорость: ${metrics.speed} записей/сек`);
        log(`Файл: ${path.basename(csvPath)} (${formatBytes(size)})`);
      }

      resolve(metrics);
    });
  });
}

/** Демонстрация backpressure: ручная запись в медленный Writable. */
async function runBackpressureDemo(options = {}) {
  const log = options.silent ? () => {} : (line) => console.log(line);
  const records = options.records || 5000;
  const highWaterMark = options.highWaterMark || 512;
  const delayMs = options.delayMs === undefined ? 0 : options.delayMs;
  const maxLogs = options.maxLogs === undefined ? 1 : options.maxLogs;

  log('=== Демонстрация backpressure ===');

  class SlowWritable extends Writable {
    constructor() {
      super({ highWaterMark });
      this.accepted = 0;
      this.overflows = 0;
      this.drains = 0;
    }

    write(chunk, encoding, callback) {
      const accepted = super.write(chunk, encoding, callback);
      if (!accepted) this.overflows += 1;
      return accepted;
    }

    _write(chunk, encoding, callback) {
      const done = () => {
        this.accepted += 1;
        callback();
      };
      if (delayMs > 0) setTimeout(done, delayMs);
      else setImmediate(done);
    }
  }

  const sink = new SlowWritable();
  let logged = 0;
  let pausedOnce = false;

  sink.on('drain', () => {
    sink.drains += 1;
    if (sink.drains <= maxLogs) log('[DRAIN] Продолжаем запись');
  });

  const finished = once(sink, 'finish');

  for (let index = 1; index <= records; index += 1) {
    const accepted = sink.write(`${index},Студент ${index},${GROUP},1,4.5,4.3\n`);
    if (!accepted) {
      if (logged < maxLogs) {
        log(`[BACKPRESSURE] Writable переполнен на ${index}-й записи`);
        log('[BACKPRESSURE] Пауза 50 мс');
        logged += 1;
      }
      if (!pausedOnce) {
        pausedOnce = true;
        await sleep(50);
      }
      if (sink.writableNeedDrain) {
        await once(sink, 'drain');
      }
    }
  }

  sink.end();
  await finished;

  log(`[DRAIN] Обработано записей: ${sink.accepted}, переполнений: ${sink.overflows}`);
  return { written: sink.accepted, overflows: sink.overflows, drains: sink.drains };
}

/** Демонстрация отмены по таймауту. */
async function runTimeoutDemo(options = {}) {
  const log = options.silent ? () => {} : (line) => console.log(line);
  const timeoutMs = options.timeoutMs || 1000;

  log('=== Отмена по таймауту ===');
  log(`Запуск с таймаутом ${timeoutMs} мс...`);

  const dir = options.dir || __dirname;
  const metrics = await runPipeline({
    ...options,
    count: options.count || 10000,
    delayMs: options.delayMs === undefined ? 2 : options.delayMs,
    timeoutMs,
    silent: true,
    dir,
    csvPath: options.csvPath || path.join(dir, 'students-timeout.csv'),
    errorLogPath: options.errorLogPath || path.join(dir, 'errors-timeout.log'),
  });

  if (metrics.aborted) {
    log('✖ Таймаут! Обработка отменена');
    log(metrics.closed ? '✔ Все потоки корректно закрыты' : '⚠ Потоки остались открыты');
    log('✔ Ресурсы освобождены');
  } else {
    log('✔ Обработка успела завершиться');
  }

  return metrics;
}

/** Обработка тех же данных через for await. */
async function runAsyncIterator(options = {}) {
  const count = options.count === undefined ? DEFAULT_COUNT : options.count;
  const log = options.silent ? () => {} : (line) => console.log(line);
  const onInvalid = options.onInvalid || (() => {});
  const startedAt = Date.now();

  const source = createStudentSource({ count, batchSize: options.batchSize });
  const validate = new ValidateTransform({ onInvalid });
  const enrich = new EnrichTransform();
  const filter = new GradeFilterTransform();

  source.pipe(validate).pipe(enrich).pipe(filter);

  let written = 0;
  for await (const student of filter) {
    if (student.grade > 3) written += 1;
  }

  const elapsedMs = Math.max(1, Date.now() - startedAt);
  const metrics = {
    written,
    errors: validate.errors,
    elapsedMs,
    speed: Math.round((written / elapsedMs) * 1000),
  };

  log('=== Сравнение с async iterator ===');
  log(`[ASYNC] Обработано: ${written} записей за ${formatElapsed(elapsedMs)}`);
  log(`Скорость: ${metrics.speed} записей/сек`);
  return metrics;
}

/** Читает первые строки CSV для вывода. */
function previewCsv(file, limit = 5) {
  const text = fs.readFileSync(file, 'utf8');
  return text.split('\n').slice(0, limit + 1).join('\n');
}

/** Запускает все демонстрации задания 5. */
async function run(options = {}) {
  const metrics = await runPipeline(options);
  if (metrics.written > 0) {
    await runBackpressureDemo(options);
    await runTimeoutDemo({ ...options, csvPath: options.timeoutCsvPath });
    await runAsyncIterator({ count: options.count, onInvalid: options.onInvalid });
  }
  return metrics;
}

module.exports = {
  DEFAULT_COUNT,
  NAMES,
  validateStudent,
  createStudentSource,
  ValidateTransform,
  EnrichTransform,
  GradeFilterTransform,
  FormatTransform,
  CsvWritable,
  createErrorLogger,
  runPipeline,
  runBackpressureDemo,
  runTimeoutDemo,
  runAsyncIterator,
  previewCsv,
  run,
};

if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
