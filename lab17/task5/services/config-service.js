'use strict';

const fs = require('fs');
const path = require('path');
const { CliError, ValidationError } = require('../utils/errors');

/** Читает и валидирует JSON-конфигурацию сборки. */
function readConfig(filePath) {
  const resolved = path.resolve(filePath);

  let raw;
  try {
    raw = fs.readFileSync(resolved, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new CliError('файл конфигурации не найден', {
        hint: 'Укажите путь через --config',
        details: `${resolved} отсутствует`,
      });
    }
    throw new CliError(`не удалось прочитать конфигурацию: ${error.message}`, {
      details: error.stack,
    });
  }

  let config;
  try {
    config = JSON.parse(raw);
  } catch (error) {
    throw new CliError('некорректный JSON в файле конфигурации', {
      hint: `Проверьте ${path.basename(resolved)}`,
      details: error.message,
    });
  }

  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new ValidationError('конфигурация должна быть объектом');
  }

  return config;
}

module.exports = { readConfig };
