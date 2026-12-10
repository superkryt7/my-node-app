'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const { defaultChunks, createChunkStream, run } = require('../task1/stream-readable');
const { GROUP, STUDENT } = require('../lib/common');

test('defaultChunks содержит четыре чанка из методички', () => {
  const chunks = defaultChunks();
  assert.equal(chunks.length, 4);
  assert.equal(chunks[0], `Группа: ${GROUP}`);
  assert.equal(chunks[1], `Студент: ${STUDENT}`);
  assert.match(chunks[2], /Лабораторная работа: №21/);
  assert.match(chunks[3], /Тема: Потоки в Node\.js/);
});

test('Readable-поток отдаёт все чанки по одному', async () => {
  const stream = createChunkStream();
  const received = [];
  stream.on('data', (chunk) => received.push(String(chunk)));
  await once(stream, 'end');
  assert.deepEqual(received, defaultChunks());
});

test('поток завершается событием end', async () => {
  const stream = createChunkStream();
  stream.resume();
  const [result] = await once(stream, 'end');
  assert.equal(result, undefined);
});

test('поток поддерживает произвольный набор чанков', async () => {
  const stream = createChunkStream(['раз', 'два', 'три']);
  const chunks = [];
  stream.on('data', (chunk) => chunks.push(chunk.toString()));
  await once(stream, 'end');
  assert.deepEqual(chunks, ['раз', 'два', 'три']);
});

test('run возвращает чанки и суммарный размер', async () => {
  const result = await run({ silent: true });
  assert.equal(result.chunks.length, 4);
  assert.ok(result.size > 0);
  assert.equal(result.size, result.chunks.reduce((sum, chunk) => sum + Buffer.byteLength(chunk), 0));
});

test('размер данных считается в байтах, а не в символах', async () => {
  const result = await run({ chunks: ['ББМО-01-23'], silent: true });
  assert.equal(result.size, Buffer.byteLength('ББМО-01-23'));
  assert.equal(result.chunks.length, 1);
});
