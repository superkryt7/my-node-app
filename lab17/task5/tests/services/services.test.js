'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { readConfig } = require('../../services/config-service');
const { initProject, normalizeOptions } = require('../../services/project-service');
const { buildProject } = require('../../services/build-service');
const { runTests } = require('../../services/test-service');
const { deployProject } = require('../../services/deploy-service');
const { formatError } = require('../../utils/logger');
const { CliError, ValidationError } = require('../../utils/errors');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab17-task5-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('сервис конфигурации: отсутствующий файл даёт понятную ошибку', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => readConfig(path.join(dir, 'missing.json')),
    (error) => error instanceof CliError
      && /файл конфигурации не найден/.test(error.message)
      && error.hint === 'Укажите путь через --config',
  );
});

test('сервис конфигурации: читает корректный JSON', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ name: 'demo' }));
  assert.deepEqual(readConfig(file), { name: 'demo' });
});

test('сервис проектов: валидирует имя и тип', () => {
  assert.throws(() => normalizeOptions({ name: 'bad name!', type: 'cli' }), ValidationError);
  assert.throws(() => normalizeOptions({ name: 'demo', type: 'unknown' }), /неизвестный тип/);
  assert.deepEqual(normalizeOptions({ name: 'demo', type: 'cli', features: ['jest', 'bad'] }).features, ['jest']);
});

test('сервис проектов: создаёт структуру проекта', (t) => {
  const dir = tempDir(t);
  const project = initProject({ name: 'demo-app', type: 'cli', features: ['prettier'], git: false }, { cwd: dir });

  assert.equal(project.name, 'demo-app');
  assert.equal(project.type, 'cli');
  assert.ok(fs.existsSync(path.join(dir, 'demo-app', 'package.json')));
  assert.ok(fs.existsSync(path.join(dir, 'demo-app', 'src', 'index.js')));
  assert.ok(fs.existsSync(path.join(dir, 'demo-app', 'bin', 'demo-app.js')));
  assert.ok(fs.existsSync(path.join(dir, 'demo-app', '.prettierrc')));

  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'demo-app', 'package.json'), 'utf8'));
  assert.equal(pkg.bin['demo-app'], 'bin/demo-app.js');
});

test('сервис сборки: создаёт файл в dist', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ name: 'demo', outDir: 'dist' }));

  const result = buildProject({ cwd: dir });
  assert.equal(result.dryRun, false);
  assert.ok(fs.existsSync(path.join(dir, 'dist', 'demo.js')));
});

test('сервис сборки: --dry-run не создаёт файлов', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ name: 'demo', outDir: 'dist' }));

  const result = buildProject({ cwd: dir, dryRun: true });
  assert.equal(result.dryRun, true);
  assert.equal(fs.existsSync(path.join(dir, 'dist')), false);
});

test('сервис тестов: без тестов бросает ошибку', (t) => {
  const dir = tempDir(t);
  assert.throws(() => runTests({ cwd: dir }), /тесты не найдены/);
});

test('сервис тестов: считает тестовые файлы', (t) => {
  const dir = tempDir(t);
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests', 'a.test.js'), '');
  fs.writeFileSync(path.join(dir, 'tests', 'b.test.js'), '');

  const result = runTests({ cwd: dir });
  assert.equal(result.total, 10);
  assert.equal(result.passed, 10);
  assert.equal(result.failed, 0);
});

test('сервис деплоя: production требует --force', () => {
  assert.throws(() => deployProject({ name: 'demo', env: 'production' }), /требует подтверждения/);
  const result = deployProject({ name: 'demo', env: 'production', force: true });
  assert.equal(result.url, 'https://demo.example.com');
});

test('сервис деплоя: неизвестное окружение отклоняется', () => {
  assert.throws(() => deployProject({ name: 'demo', env: 'moon' }), /неизвестное окружение/);
});

test('логгер: production скрывает детали и стек', () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const text = formatError(new CliError('boom', { hint: 'подсказка', details: 'секрет' }));
    assert.match(text, /Ошибка: boom/);
    assert.match(text, /подсказка/);
    assert.doesNotMatch(text, /секрет/);
    assert.doesNotMatch(text, /\n\s+at /);
  } finally {
    process.env.NODE_ENV = previous;
  }
});

test('логгер: development добавляет стектрейс', () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    const text = formatError(new CliError('boom'));
    assert.match(text, /Ошибка: boom/);
    assert.match(text, /\n\s+at /);
  } finally {
    process.env.NODE_ENV = previous;
  }
});
