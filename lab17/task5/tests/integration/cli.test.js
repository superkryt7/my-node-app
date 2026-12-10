'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BIN = path.resolve(__dirname, '..', '..', 'bin', 'my-cli.js');

function cli(args = [], options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    cwd: options.cwd || process.cwd(),
    env: { ...process.env, NO_COLOR: '1', ...(options.env || {}) },
    input: options.input,
    timeout: 30000,
  });
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab17-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('задание 5: --help выводит все команды', () => {
  const result = cli(['--help']);
  assert.equal(result.status, 0);
  for (const command of ['init', 'build', 'test', 'deploy']) {
    assert.match(result.stdout, new RegExp(command));
  }
});

test('задание 5: --version выводит версию', () => {
  const result = cli(['--version']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), '1.0.0');
});

test('задание 5: неизвестная команда возвращает код 1', () => {
  const result = cli(['unknown']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unknown command/i);
});

test('задание 5: init создаёт проект', (t) => {
  const dir = tempDir(t);
  const result = cli(['init', '--name', 'my-app', '--type', 'cli', '--git'], { cwd: dir });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Проект "my-app" создан/);
  assert.ok(fs.existsSync(path.join(dir, 'my-app', 'package.json')));
  assert.ok(fs.existsSync(path.join(dir, 'my-app', 'bin', 'my-app.js')));
});

test('задание 5: init отклоняет некорректное имя', (t) => {
  const dir = tempDir(t);
  const result = cli(['init', '--name', 'bad name!', '--type', 'cli'], { cwd: dir });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /некорректное название проекта/);
});

test('задание 5: build без конфигурации даёт краткую ошибку в production', (t) => {
  const dir = tempDir(t);
  const result = cli(['build'], { cwd: dir, env: { NODE_ENV: 'production' } });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /файл конфигурации не найден/);
  assert.match(result.stderr, /Укажите путь через --config/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('задание 5: build в development показывает стектрейс', (t) => {
  const dir = tempDir(t);
  const result = cli(['build'], { cwd: dir, env: { NODE_ENV: 'development' } });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /файл конфигурации не найден/);
  assert.match(result.stderr, /\n\s+at /);
});

test('задание 5: build собирает проект по конфигурации', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ name: 'my-app', outDir: 'dist' }));

  const result = cli(['build', '--config', 'config.json'], { cwd: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Сборка завершена/);
  assert.ok(fs.existsSync(path.join(dir, 'dist', 'my-app.js')));
});

test('задание 5: build --dry-run не изменяет файлы', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ name: 'my-app', outDir: 'dist' }));

  const result = cli(['build', '--dry-run'], { cwd: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /\[DRY-RUN\]/);
  assert.equal(fs.existsSync(path.join(dir, 'dist')), false);
});

test('задание 5: test запускает тесты проекта', (t) => {
  const dir = tempDir(t);
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests', 'index.test.js'), '');

  const result = cli(['test'], { cwd: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Пройдено: 5\/5 тестов/);
  assert.match(result.stderr, /Покрытие: 87%/);
});

test('задание 5: deploy без --force в неинтерактивном режиме отклоняется', (t) => {
  const dir = tempDir(t);
  const result = cli(['deploy', '--env', 'production'], { cwd: dir });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--force/);
});

test('задание 5: deploy --force разворачивает проект', (t) => {
  const dir = tempDir(t);
  const result = cli(['deploy', '--env', 'production', '--force', '--name', 'my-app'], { cwd: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Развёрнуто успешно/);
  assert.match(result.stderr, /https:\/\/my-app\.example\.com/);
});

test('задание 5: uncaughtException перехватывается без стектрейса в production', () => {
  const result = cli(['crash'], { env: { NODE_ENV: 'production' } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Ошибка: демонстрационная непредвиденная ошибка/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('задание 5: unhandledRejection перехватывается', () => {
  const result = cli(['crash', '--rejection'], { env: { NODE_ENV: 'production' } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /демонстрационный unhandledRejection/);
});
