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

class ConflictError extends AppError {
  constructor(message, code = 'CONFLICT') {
    super(message, { status: 409, code });
    this.name = 'ConflictError';
  }
}

const NETWORK_ERROR_NAMES = new Set([
  'MongoNetworkError',
  'MongoServerSelectionError',
  'MongoTimeoutError',
  'MongoNotConnectedError',
  'MongoTopologyClosedError',
]);

function isDuplicateKey(error) {
  return Boolean(error && (error.code === 11000 || error.code === 11001));
}

function classifyMongoError(error) {
  if (!error) return 'other';
  if (isDuplicateKey(error)) return 'conflict';
  if (error.name === 'MongoServerError' && (error.code === 18 || error.code === 13)) {
    return error.code === 18 ? 'auth' : 'forbidden';
  }
  if (NETWORK_ERROR_NAMES.has(error.name)) {
    return /Authentication failed/i.test(error.message || '') ? 'auth' : 'network';
  }
  if (error.name === 'BSONError' || error.name === 'BSONTypeError') return 'validation';
  return 'other';
}

function mapMongoErrorToHttp(error) {
  if (error instanceof AppError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (!error) {
    return { status: 500, code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' };
  }
  if (isDuplicateKey(error)) {
    const writeError = Array.isArray(error.writeErrors) ? error.writeErrors[0] : null;
    const keyPattern = error.keyPattern
      || (writeError && writeError.err && writeError.err.keyPattern)
      || null;
    const field = keyPattern ? Object.keys(keyPattern)[0] : null;
    return {
      status: 409,
      code: 'CONFLICT',
      message: field
        ? `Документ с таким значением поля ${field} уже существует`
        : 'Документ с такими данными уже существует',
    };
  }
  if (error.name === 'MongoServerError' && error.code === 18) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Неверные учётные данные MongoDB',
    };
  }
  if (error.name === 'MongoServerSelectionError' || error.name === 'MongoNetworkError') {
    if (/Authentication failed/i.test(error.message || '')) {
      return {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Неверные учётные данные MongoDB',
      };
    }
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Сервер MongoDB недоступен',
    };
  }
  if (error.name === 'BSONError' || error.name === 'BSONTypeError' || error.name === 'CastError') {
    return {
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Некорректный идентификатор документа',
    };
  }
  if (error.name === 'MongoServerError' && error.code === 121) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Документ не прошёл валидацию на уровне MongoDB',
    };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Внутренняя ошибка сервера',
  };
}

function describeMongoError(error, config = {}) {
  const host = config.host || 'localhost';
  const port = config.port || 27017;
  const user = config.user || 'student';
  const message = (error && error.message) || String(error);
  if (isDuplicateKey(error)) {
    const key = error.keyValue ? JSON.stringify(error.keyValue) : 'уникальное поле';
    return `[E11000 duplicate key] Документ с такими данными уже существует: ${key}`;
  }
  if (error && error.name === 'MongoServerError' && error.code === 18) {
    return `[AuthenticationFailed] Неверный логин или пароль пользователя ${user}`;
  }
  if (/Authentication failed/i.test(message)) {
    return `[AuthenticationFailed] Неверный логин или пароль пользователя ${user}`;
  }
  if (/ECONNREFUSED/i.test(message)) {
    return `[ECONNREFUSED] Сервер MongoDB недоступен: ${host}:${port}`;
  }
  if (error && error.name === 'MongoServerSelectionError') {
    return `[MongoServerSelectionError] Не удалось подключиться к ${host}:${port}`;
  }
  if (error && error.name === 'MongoNetworkError') {
    return `[MongoNetworkError] Соединение с MongoDB потеряно: ${message}`;
  }
  if (error && error.name === 'BSONError') {
    return `[BSONError] Некорректный ObjectId: ${message}`;
  }
  return `[${(error && error.name) || 'ERROR'}] ${message}`;
}

module.exports = {
  AppError,
  ValidationError,
  NotFoundError,
  ConflictError,
  NETWORK_ERROR_NAMES,
  isDuplicateKey,
  classifyMongoError,
  mapMongoErrorToHttp,
  describeMongoError,
};
