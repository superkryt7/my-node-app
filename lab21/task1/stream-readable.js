'use strict';

/**
 * Задание 1. Простой Readable-поток и чтение в flowing-режиме.
 *
 * Поток создаётся через stream.Readable, данные генерируются в _read()
 * по одному чанку. Чтение идёт по событию data, окончание — по событию end.
 */

const { Readable } = require('stream');
const { GROUP, STUDENT, formatBytes } = require('../lib/common');

/** Чанки, которые генерирует поток. */
function defaultChunks() {
  return [
    `Группа: ${GROUP}`,
    `Студент: ${STUDENT}`,
    'Лабораторная работа: №21',
    'Тема: Потоки в Node.js',
  ];
}

/**
 * Создаёт Readable-поток, который отдаёт строки по одной.
 *
 * @param {string[]} chunks список чанков
 * @returns {Readable}
 */
function createChunkStream(chunks = defaultChunks()) {
  let index = 0;
  return new Readable({
    encoding: 'utf8',
    read() {
      if (index < chunks.length) {
        this.push(chunks[index]);
        index += 1;
        return;
      }
      this.push(null);
    },
  });
}

/** Запускает демонстрацию и возвращает собранную статистику. */
function run({ chunks = defaultChunks(), silent = false } = {}) {
  return new Promise((resolve, reject) => {
    const log = silent ? () => {} : (line) => console.log(line);
    const stream = createChunkStream(chunks);
    const received = [];
    let size = 0;

    log('=== Демонстрация Readable-потока ===');

    stream.on('data', (chunk) => {
      const text = String(chunk);
      received.push(text);
      size += Buffer.byteLength(text, 'utf8');
      log(`[CHUNK ${received.length}] ${text}`);
    });

    stream.on('error', (error) => {
      log(`[ERROR] ${error.message}`);
      reject(error);
    });

    stream.on('end', () => {
      log('[END] Поток завершён');
      log(`Всего получено чанков: ${received.length}`);
      log(`Общий размер данных: ${formatBytes(size)}`);
      resolve({ chunks: received, size });
    });
  });
}

module.exports = {
  defaultChunks,
  createChunkStream,
  run,
};

if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
