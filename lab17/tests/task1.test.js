'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { run } = require('../task1/my-cli');

function capture(argv) {
  let stdout = '';
  let stderr = '';
  const code = run(argv, {
    stdout: { write: (chunk) => { stdout += chunk; } },
    stderr: { write: (chunk) => { stderr += chunk; } },
  });
  return { code, stdout, stderr };
}

test('задание 1: запуск без аргументов выводит справку и код 0', () => {
  const result = capture([]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Использование: my-cli/);
  assert.match(result.stdout, /greet <имя>/);
  assert.equal(result.stderr, '');
});

test('задание 1: greet выводит приветствие и код 0', () => {
  const result = capture(['greet', 'Иван']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Привет, Иван!/);
  assert.match(result.stdout, /группы 478/);
});

test('задание 1: info выводит сведения о студенте и группе', () => {
  const result = capture(['info']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Группа: 478/);
  assert.match(result.stdout, /Лабораторная работа: №17/);
});

test('задание 1: неизвестная команда завершается с кодом 1', () => {
  const result = capture(['unknown']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /неизвестная команда "unknown"/);
  assert.match(result.stderr, /my-cli --help/);
});

test('задание 1: greet без имени завершается с кодом 1', () => {
  const result = capture(['greet']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /не указано имя/);
});

test('задание 1: --version выводит версию', () => {
  const result = capture(['--version']);
  assert.equal(result.code, 0);
  assert.equal(result.stdout.trim(), '1.0.0');
});
