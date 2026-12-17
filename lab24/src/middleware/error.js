'use strict';

const { logger } = require('../utils/logger');
const { AppError, ValidationError, ConflictError, mapMongoError } = require('../utils/errors');
const { formatJoiErrors } = require('../utils/validation');

function normalizeError(error) {
  if (error instanceof AppError) return error;
  const mappedMongo = mapMongoError(error);
  if (mappedMongo) return mappedMongo;
  if (error && error.name === 'ValidationError' && Array.isArray(error.details)) {
    return new ValidationError(formatJoiErrors(error));
  }
  if (error && error.name === 'MulterError') {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new AppError('File too large (max 2 MB)', 400);
    }
    return new AppError(`Upload error: ${error.message}`, 400);
  }
  if (error && error.status === 400) {
    return new AppError('Invalid JSON body', 400);
  }
  if (error && error.code === 11000) {
    return new ConflictError('Email already exists');
  }
  return new AppError('Internal server error', 500);
}

function buildErrorBody(error) {
  const body = { error: error.message, status: error.status };
  if (error.details) body.details = error.details;
  if (error.code) body.code = error.code;
  if (error.action) body.action = error.action;
  if (error.hint) body.message = error.hint;
  return body;
}

function createErrorMiddleware(targetLogger = logger) {
  return async function errorMiddleware(ctx, next) {
    try {
      await next();
    } catch (error) {
      const appError = normalizeError(error);
      ctx.status = appError.status;
      ctx.body = buildErrorBody(appError);
      if (appError.status >= 500) {
        targetLogger.error(`[ERROR] ${ctx.method} ${ctx.path} -> ${appError.status}: ${appError.message}`, {
          stack: error && error.stack,
        });
      } else {
        targetLogger.warn(`[ERROR] ${ctx.method} ${ctx.path} -> ${appError.status}: ${appError.message}`, {
          details: appError.details,
        });
      }
    }
  };
}

module.exports = {
  normalizeError,
  buildErrorBody,
  createErrorMiddleware,
  errorMiddleware: createErrorMiddleware(),
};
