'use strict';

const chalk = require('chalk');

const supportsColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = supportsColor ? chalk : new chalk.Instance({ level: 0 });

function success(message) {
  return paint.green(`✔ ${message}`);
}

function warning(message) {
  return paint.yellow(`⚠ ${message}`);
}

function failure(message) {
  return paint.red(`✖ ${message}`);
}

function info(message) {
  return paint.blue(message);
}

function verbose(enabled, message) {
  if (enabled) {
    process.stderr.write(`${paint.gray('[VERBOSE]')} ${message}\n`);
  }
}

/** Данные программы — только в stdout. */
function writeData(value, stream = process.stdout) {
  stream.write(`${JSON.stringify(value, null, 2)}\n`);
}

/** Логи, предупреждения и ошибки — в stderr. */
function log(message, stream = process.stderr) {
  stream.write(`${message}\n`);
}

module.exports = { paint, success, warning, failure, info, verbose, writeData, log, supportsColor };
