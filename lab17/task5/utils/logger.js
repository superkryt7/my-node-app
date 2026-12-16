'use strict';

const { CliError } = require('./errors');

/** production — краткие сообщения, development — подробные трейсы. */
function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function isDevelopment() {
  return process.env.NODE_ENV === 'development';
}

/**
 * Формирует текст ошибки для stderr.
 * В production убирает детали и стектрейс, в development — добавляет стек.
 */
function formatError(error) {
  const lines = [];

  if (error instanceof CliError) {
    lines.push(`Ошибка: ${error.message}`);
    if (error.hint) {
      lines.push(error.hint);
    }
    if (error.details && !isProduction()) {
      lines.push(`Подробности: ${error.details}`);
    }
  } else {
    lines.push(`Ошибка: ${error && error.message ? error.message : 'неизвестная ошибка'}`);
  }

  if (isDevelopment() && error && error.stack) {
    lines.push(error.stack);
  }

  return lines.join('\n');
}

/** Единая точка обработки фатальных ошибок: сообщение в stderr и код 1. */
function handleFatal(error) {
  const exitCode = error instanceof CliError ? error.exitCode : 1;
  process.stderr.write(`${formatError(error)}\n`);
  process.exitCode = exitCode;
}

module.exports = { formatError, handleFatal, isProduction, isDevelopment };
