'use strict';

/**
 * Задание 2. Writable-поток, запись данных и backpressure.
 *
 * Поток принимает чанки, выводит их с префиксом [WRITE] и имитирует
 * задержку обработки. Маленький highWaterMark позволяет показать, что
 * write() возвращает false, а запись продолжается после события drain.
 */

const { Writable } = require('stream');
const { once } = require('events');
const { plural } = require('../lib/common');
const { defaultChunks } = require('../task1/stream-readable');

/** Writable-поток с префиксом и искусственной задержкой. */
class PrefixedWritable extends Writable {
  constructor(options = {}) {
    super({ highWaterMark: options.highWaterMark || 16 });
    this.prefix = options.prefix || '[WRITE]';
    this.delay = options.delay === undefined ? 40 : options.delay;
    this.onChunk = options.onChunk || null;
    this.chunks = [];
  }

  _write(chunk, encoding, callback) {
    const text = chunk.toString();
    this.chunks.push(text);
    if (this.onChunk) this.onChunk(text, this);
    setTimeout(callback, this.delay);
  }
}

/**
 * Запускает демонстрацию записи.
 *
 * @returns {Promise<{chunks: string[], results: boolean[], drains: number}>}
 */
async function run({
  chunks = defaultChunks(),
  delay = 40,
  highWaterMark = 16,
  silent = false,
} = {}) {
  const log = silent ? () => {} : (line) => console.log(line);
  const results = [];
  let drains = 0;

  const sink = new PrefixedWritable({
    highWaterMark,
    delay,
    onChunk: (text) => log(`[WRITE] ${text}`),
  });

  sink.on('drain', () => {
    drains += 1;
    log('[DRAIN] Буфер освобождён, продолжаем запись');
  });

  sink.on('error', (error) => log(`[ERROR] ${error.message}`));

  log('=== Демонстрация Writable-потока ===');

  const finished = once(sink, 'finish');

  for (const chunk of chunks) {
    const accepted = sink.write(chunk);
    results.push(accepted);
    log(`write() вернул: ${accepted}${accepted ? '' : ' ← буфер переполнен!'}`);
    if (!accepted) {
      await once(sink, 'drain');
    }
  }

  sink.end();
  await finished;

  log('[FINISH] Все данные записаны');
  log(
    `Всего записано: ${sink.chunks.length} ` +
      `${plural(sink.chunks.length, 'чанк', 'чанка', 'чанков')}`,
  );

  return { chunks: sink.chunks.slice(), results, drains };
}

module.exports = {
  PrefixedWritable,
  run,
};

if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
