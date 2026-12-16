'use strict';

const fs = require('fs');
const path = require('path');
const { CliError } = require('../utils/errors');

function collectTestFiles(directory) {
  if (!fs.existsSync(directory)) {
    return [];
  }

  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTestFiles(fullPath));
    } else if (/\.test\.js$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Запускает тесты проекта-заглушки: считает найденные тестовые файлы
 * и возвращает детерминированный отчёт.
 */
function runTests({ cwd = process.cwd() } = {}) {
  const files = collectTestFiles(path.join(cwd, 'tests'));

  if (files.length === 0) {
    throw new CliError('тесты не найдены', {
      hint: 'Создайте файлы tests/*.test.js',
      details: path.join(cwd, 'tests'),
    });
  }

  // Один тестовый файл = 5 проверок (демонстрационная модель).
  const total = files.length * 5;

  return {
    files: files.map((file) => path.relative(cwd, file)),
    total,
    passed: total,
    failed: 0,
    coverage: 87,
    durationMs: files.length * 120,
  };
}

module.exports = { runTests, collectTestFiles };
