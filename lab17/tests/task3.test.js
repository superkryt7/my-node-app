'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('./helpers');

const CLI = path.resolve(__dirname, '..', 'task3', 'cli.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab17-task3-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('задание 3: неинтерактивный режим со всеми флагами не запускает диалог', (t) => {
  const dir = tempDir(t);
  const result = run(
    CLI,
    ['init', '--name', 'my-project', '--type', 'cli', '--typescript', '--prettier', '--git'],
    { cwd: dir },
  );

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Проект "my-project" успешно инициализирован/);
  assert.match(result.stdout, /Тип: CLI-утилита/);
  assert.match(result.stdout, /Опции: TypeScript, Prettier/);

  const projectDir = path.join(dir, 'my-project');
  assert.ok(fs.existsSync(path.join(projectDir, 'package.json')));
  assert.ok(fs.existsSync(path.join(projectDir, 'bin', 'my-project.js')));
  assert.ok(fs.existsSync(path.join(projectDir, 'tsconfig.json')));
  assert.ok(fs.existsSync(path.join(projectDir, '.prettierrc')));
});

test('задание 3: --no-interactive без данных завершается с кодом 1', (t) => {
  const dir = tempDir(t);
  const result = run(CLI, ['init', '--no-interactive'], { cwd: dir, input: '' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /в неинтерактивном режиме необходимо указать --name и --type/);
});

test('задание 3: данные из stdin отключают интерактивность автоматически', (t) => {
  const dir = tempDir(t);
  const result = run(CLI, ['init', '--no-interactive'], { cwd: dir, input: 'my-project\n' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /недостаточно данных\. Укажите --type/);
});

test('задание 3: данные из stdin заполняют имя и тип', (t) => {
  const dir = tempDir(t);
  const result = run(CLI, ['init', '--no-interactive'], {
    cwd: dir,
    input: 'stdin-project\nlibrary\n',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Проект "stdin-project" успешно инициализирован/);
  assert.match(result.stdout, /Тип: Библиотека/);
  assert.ok(fs.existsSync(path.join(dir, 'stdin-project', 'package.json')));
});

test('задание 3: неизвестный тип проекта отклоняется', (t) => {
  const dir = tempDir(t);
  const result = run(CLI, ['init', '--name', 'demo', '--type', 'unknown'], { cwd: dir });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /неизвестный тип проекта "unknown"/);
});

test('задание 3: опции checkbox влияют на package.json', (t) => {
  const dir = tempDir(t);
  const result = run(
    CLI,
    ['init', '--name', 'demo-app', '--type', 'web', '--eslint', '--jest'],
    { cwd: dir },
  );
  assert.equal(result.status, 0, result.stderr);

  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'demo-app', 'package.json'), 'utf8'));
  assert.equal(pkg.devDependencies.eslint, '^9.0.0');
  assert.equal(pkg.devDependencies.jest, '^29.7.0');
  assert.equal(pkg.scripts.test, 'jest');
});
