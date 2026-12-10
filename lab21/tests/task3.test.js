'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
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
} = require('../task3/stream-pipe');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab21-task3-'));

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('createInputFile создаёт файл ровно заданного размера', () => {
  const file = path.join(tmpDir, 'input.txt');
  const size = createInputFile(file, 512);
  assert.equal(size, 512);
  assert.equal(fs.statSync(file).size, 512);
});

test('UpperCaseTransform переводит текст в верхний регистр', async () => {
  const chunks = [];
  const transform = new UpperCaseTransform();
  transform.on('data', (chunk) => chunks.push(chunk.toString()));
  transform.end('привет');
  await new Promise((resolve) => transform.on('end', resolve));
  assert.equal(chunks.join(''), 'ПРИВЕТ');
});

test('ReverseTransform разворачивает символы', async () => {
  const chunks = [];
  const transform = new ReverseTransform();
  transform.on('data', (chunk) => chunks.push(chunk.toString()));
  transform.end('абв');
  await new Promise((resolve) => transform.on('end', resolve));
  assert.equal(chunks.join(''), 'вба');
});

test('pipeCopy копирует файл побайтово', async () => {
  const src = path.join(tmpDir, 'pipe-src.txt');
  const dest = path.join(tmpDir, 'pipe-dest.txt');
  createInputFile(src, 256);
  const size = await pipeCopy(src, dest);
  assert.equal(size, 256);
  assert.ok(compareFiles(src, dest));
});

test('pipelineCopy копирует файл побайтово', async () => {
  const src = path.join(tmpDir, 'pipeline-src.txt');
  const dest = path.join(tmpDir, 'pipeline-dest.txt');
  createInputFile(src, 300);
  const size = await pipelineCopy(src, dest);
  assert.equal(size, 300);
  assert.ok(compareFiles(src, dest));
});

test('pipeError оставляет целевой поток открытым', async () => {
  const dest = path.join(tmpDir, 'leak.txt');
  const result = await pipeError(path.join(tmpDir, 'missing.txt'), dest);
  assert.equal(result.error.code, 'ENOENT');
  assert.equal(result.writableEnded, false);
  result.target.destroy();
});

test('pipelineError закрывает все потоки', async () => {
  const dest = path.join(tmpDir, 'safe.txt');
  const result = await pipelineError(path.join(tmpDir, 'missing.txt'), dest);
  assert.equal(result.error.code, 'ENOENT');
  assert.equal(result.sourceClosed, true);
  assert.equal(result.targetClosed, true);
});

test('chainCopy применяет цепочку преобразований', async () => {
  const src = path.join(tmpDir, 'chain-src.txt');
  const dest = path.join(tmpDir, 'chain-dest.txt');
  createInputFile(src, 128);
  const size = await chainCopy(src, dest);
  assert.ok(size > 0);
  assert.ok(compareFiles(src, dest) === false);
});

test('run выполняет все демонстрации задания 3', async () => {
  const dir = path.join(tmpDir, 'run');
  const result = await run({ dir, silent: true });
  assert.equal(result.size, 1024);
  assert.equal(result.pipeSize, 1024);
  assert.equal(result.pipelineSize, 1024);
  assert.ok(result.chainSize > 0);
  assert.equal(result.same, true);
});
