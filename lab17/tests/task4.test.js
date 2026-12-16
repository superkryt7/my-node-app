'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('./helpers');

const CLI = path.resolve(__dirname, '..', 'task4', 'cli.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab17-task4-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('задание 4: успешная обработка выводит данные в stdout', (t) => {
  const dir = tempDir(t);
  const first = path.join(dir, 'a.txt');
  const second = path.join(dir, 'b.txt');
  fs.writeFileSync(first, 'one\ntwo\n');
  fs.writeFileSync(second, 'three\n');

  const result = run(CLI, ['process', '--files', first, second], { cwd: dir });
  assert.equal(result.status, 0, result.stderr);

  const payload = JSON.parse(result.stdout);
  assert.equal(payload.total, 2);
  assert.equal(payload.processedCount, 2);
  assert.equal(payload.skippedCount, 0);
  assert.equal(payload.files[0].status, 'ok');

  // При перенаправлении stdout в файл успешные логи не выводятся (Silence is Golden).
  assert.doesNotMatch(result.stdout, /✔/);
});

test('задание 4: отсутствующий файл даёт предупреждение в stderr и код 1', (t) => {
  const dir = tempDir(t);
  const existing = path.join(dir, 'a.txt');
  fs.writeFileSync(existing, 'data\n');

  const result = run(CLI, ['process', '--files', existing, 'missing.txt'], { cwd: dir });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Файл missing\.txt не найден/);

  const payload = JSON.parse(result.stdout);
  assert.equal(payload.processedCount, 1);
  assert.equal(payload.skippedCount, 1);
  assert.equal(payload.skipped[0].status, 'missing');
});

test('задание 4: --output сохраняет результат в файл', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'a.txt');
  const output = path.join(dir, 'output.json');
  fs.writeFileSync(file, 'data\n');

  const result = run(CLI, ['process', '--files', file, '--output', output], { cwd: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fs.existsSync(output));

  const payload = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(payload.total, 1);
});

test('задание 4: без --files команда завершается с кодом 1', () => {
  const result = run(CLI, ['process']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--files/);
});
