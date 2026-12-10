'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('./helpers');

const CLI = path.resolve(__dirname, '..', 'task2', 'cli.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab17-task2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('задание 2: --version выводит версию', () => {
  const result = run(CLI, ['--version']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), '1.0.0');
});

test('задание 2: --help выводит автоматически сгенерированную справку', () => {
  const result = run(CLI, ['--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage: my-cli/);
  assert.match(result.stdout, /generate/);
  assert.match(result.stdout, /convert/);
});

test('задание 2: generate --help показывает опции подкоманды', () => {
  const result = run(CLI, ['generate', '--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /--type <type>/);
  assert.match(result.stdout, /--output <path>/);
  assert.match(result.stdout, /--force/);
  assert.match(result.stdout, /--dry-run/);
});

test('задание 2: недопустимый тип отчёта даёт код 1', () => {
  const result = run(CLI, ['generate', '--type', 'unknown']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /недопустимый тип отчёта "unknown"/);
  assert.match(result.stderr, /html, pdf, json, csv/);
});

test('задание 2: generate создаёт JSON-отчёт', (t) => {
  const dir = tempDir(t);
  const output = path.join(dir, 'report.json');
  const result = run(CLI, ['generate', '--type', 'json', '--output', output, '--force']);
  assert.equal(result.status, 0);
  assert.ok(fs.existsSync(output));
  const payload = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.match(payload.title, /Laboratory work No\. 17/);
  assert.equal(payload.group, '478');
});

test('задание 2: generate --dry-run не создаёт файл', (t) => {
  const dir = tempDir(t);
  const result = run(CLI, ['generate', '--type', 'html', '--dry-run'], { cwd: dir });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /\[DRY-RUN\]/);
  assert.equal(fs.existsSync(path.join(dir, 'output.html')), false);
});

test('задание 2: --verbose выводит подробности', (t) => {
  const dir = tempDir(t);
  const output = path.join(dir, 'report.csv');
  const result = run(CLI, ['generate', '--type', 'csv', '--output', output, '--verbose', '--force']);
  assert.equal(result.status, 0);
  assert.match(result.stderr, /\[VERBOSE\] Запуск генерации отчёта/);
  assert.match(result.stderr, /\[VERBOSE\] Тип отчёта: csv/);
});

test('задание 2: convert превращает CSV в JSON', (t) => {
  const dir = tempDir(t);
  const input = path.join(dir, 'data.csv');
  const output = path.join(dir, 'data.json');
  fs.writeFileSync(input, 'name,age\nIvan,20\nAnna,21\n');

  const result = run(CLI, ['convert', '--input', input, '--format', 'json', '--output', output, '--force']);
  assert.equal(result.status, 0);
  const rows = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Ivan');
  assert.equal(rows[1].age, '21');
});
