'use strict';

class AppError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR' } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

class ValidationError extends AppError {
  constructor(message, code = 'VALIDATION_ERROR') {
    super(message, { status: 400, code });
    this.name = 'ValidationError';
  }
}

class NotFoundError extends AppError {
  constructor(message, code = 'NOT_FOUND') {
    super(message, { status: 404, code });
    this.name = 'NotFoundError';
  }
}

const NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'PROTOCOL_CONNECTION_LOST',
  'ENOTFOUND',
  'ECONNRESET',
  'EPIPE',
]);

function classifyMysqlError(error) {
  const code = error && error.code;
  if (NETWORK_ERROR_CODES.has(code)) return 'network';
  if (code === 'ER_ACCESS_DENIED_ERROR') return 'auth';
  if (code === 'ER_PARSE_ERROR') return 'syntax';
  if (code === 'ER_DUP_ENTRY') return 'conflict';
  if (code === 'ER_NO_REFERENCED_ROW' || code === 'ER_NO_REFERENCED_ROW_2') return 'constraint';
  if (code === 'ER_BAD_NULL_ERROR') return 'constraint';
  return 'other';
}

function mapMysqlErrorToHttp(error) {
  if (error instanceof AppError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (!error) {
    return { status: 500, code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' };
  }
  switch (error.code) {
    case 'ER_DUP_ENTRY':
      return {
        status: 409,
        code: 'CONFLICT',
        message: 'Запись с такими данными уже существует',
      };
    case 'ER_NO_REFERENCED_ROW':
    case 'ER_NO_REFERENCED_ROW_2':
      return {
        status: 400,
        code: 'BAD_REQUEST',
        message: 'Нарушение ссылочной целостности: связанная запись не найдена',
      };
    case 'ECONNREFUSED':
      return {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Сервер MySQL/MariaDB недоступен',
      };
    case 'PROTOCOL_CONNECTION_LOST':
    case 'ETIMEDOUT':
      return {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Соединение с сервером MySQL/MariaDB потеряно',
      };
    case 'ER_PARSE_ERROR':
      return {
        status: 500,
        code: 'DATABASE_ERROR',
        message: 'Ошибка синтаксиса SQL-запроса',
      };
    case 'ER_BAD_NULL_ERROR':
      return {
        status: 400,
        code: 'BAD_REQUEST',
        message: 'Обязательное поле не может быть NULL',
      };
    default:
      return {
        status: 500,
        code: 'INTERNAL_ERROR',
        message: 'Внутренняя ошибка сервера',
      };
  }
}

function describeConnectionError(error, config = {}) {
  const host = config.host || 'localhost';
  const port = config.port || 3306;
  const user = config.user || 'student';
  const code = error && error.code;
  if (code === 'ECONNREFUSED') {
    return `[ECONNREFUSED] Сервер недоступен: ${host}:${port}`;
  }
  if (code === 'ER_ACCESS_DENIED_ERROR') {
    return `[ER_ACCESS_DENIED_ERROR] Неверный пароль для пользователя ${user}`;
  }
  if (code === 'ETIMEDOUT') {
    return `[ETIMEDOUT] Превышено время ожидания подключения к ${host}:${port}`;
  }
  if (code === 'PROTOCOL_CONNECTION_LOST') {
    return '[PROTOCOL_CONNECTION_LOST] Соединение с сервером потеряно';
  }
  if (code === 'ENOTFOUND') {
    return `[ENOTFOUND] Хост не найден: ${host}`;
  }
  return `[${code || 'ERROR'}] ${error && error.message ? error.message : String(error)}`;
}

module.exports = {
  AppError,
  ValidationError,
  NotFoundError,
  NETWORK_ERROR_CODES,
  classifyMysqlError,
  mapMysqlErrorToHttp,
  describeConnectionError,
};
