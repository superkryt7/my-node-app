'use strict';

class AppError extends Error {
  constructor(message, status = 500, options = {}) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    if (options.details) this.details = options.details;
    if (options.code) this.code = options.code;
    if (options.action) this.action = options.action;
    if (options.hint) this.hint = options.hint;
  }
}

class ValidationError extends AppError {
  constructor(details = []) {
    super('Validation failed', 400, { details });
  }
}

class NotFoundError extends AppError {
  constructor(message = 'User not found') {
    super(message, 404);
  }
}

class ConflictError extends AppError {
  constructor(message = 'Email already exists') {
    super(message, 409);
  }
}

class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized', options = {}) {
    super(message, 401, options);
  }
}

class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, 403);
  }
}

class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests') {
    super(message, 429);
  }
}

function mapMongoError(error) {
  if (error && error.code === 11000) {
    return new ConflictError('Email already exists');
  }
  return null;
}

module.exports = {
  AppError,
  ValidationError,
  NotFoundError,
  ConflictError,
  UnauthorizedError,
  ForbiddenError,
  TooManyRequestsError,
  mapMongoError,
};
