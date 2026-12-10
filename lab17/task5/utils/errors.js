'use strict';

/** Ошибки приложения с понятным сообщением, подсказкой и кодом возврата. */
class CliError extends Error {
  constructor(message, { hint, details, exitCode = 1 } = {}) {
    super(message);
    this.name = 'CliError';
    this.hint = hint;
    this.details = details;
    this.exitCode = exitCode;
  }
}

/** Ошибка валидации пользовательского ввода. */
class ValidationError extends CliError {
  constructor(message, options = {}) {
    super(message, options);
    this.name = 'ValidationError';
    this.exitCode = 1;
  }
}

module.exports = { CliError, ValidationError };
