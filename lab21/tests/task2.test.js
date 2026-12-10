'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const { PrefixedWritable, run } = require('../task2/stream-writable');
const { defaultChunks } = require('../task1/stream-readable');

test('PrefixedWritable принимает чанки и завершается событием finish', async () => {
  const sink = new PrefixedWritable({ delay: 0 });
  sink.write('первый');
  sink.write('второй');
  sink.end();
  await once(sink, 'finish');
  assert.deepEqual(sink.chunks, ['первый', 'второй']);
});

test('PrefixedWritable вызывает onChunk для каждого чанка', async () => {
  const seen = [];
  const sink = new PrefixedWritable({ delay: 0, onChunk: (text) => seen.push(text) });
  sink.write('раз');
  sink.end();
  await once(sink, 'finish');
  assert.deepEqual(seen, ['раз']);
});

test('run записывает все чанки из задания 1', async () => {
  const result = await run({ delay: 0, silent: true });
  assert.deepEqual(result.chunks, defaultChunks());
  assert.equal(result.chunks.length, 4);
});

test('маленький highWaterMark приводит к переполнению буфера', async () => {
  const result = await run({ chunks: ['a'.repeat(64), 'b'.repeat(64)], delay: 10, highWaterMark: 16, silent: true });
  assert.ok(result.results.includes(false));
  assert.ok(result.drains >= 1);
});

test('run возвращает массив результатов write() для каждого чанка', async () => {
  const result = await run({ delay: 0, silent: true });
  assert.equal(result.results.length, defaultChunks().length);
  assert.ok(result.results.every((value) => typeof value === 'boolean'));
});

test('событие drain наступает после освобождения буфера', async () => {
  const sink = new PrefixedWritable({ delay: 5, highWaterMark: 8 });
  const accepted = sink.write('x'.repeat(32));
  assert.equal(accepted, false);
  await once(sink, 'drain');
  sink.end();
  await once(sink, 'finish');
  assert.deepEqual(sink.chunks, ['x'.repeat(32)]);
});
