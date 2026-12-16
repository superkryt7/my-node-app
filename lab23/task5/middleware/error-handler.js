'use strict';

const { AppError, mapMongoErrorToHttp } = require('../../lib/errors');

function createErrorHandler(options = {}) {
  const { log = () => {} } = options;
  return async function errorHandler(ctx, next) {
    try {
      await next();
      if (ctx.status === 404 && ctx.body === undefined) {
        ctx.status = 404;
        ctx.body = {
          error: {
            code: 'NOT_FOUND',
            message: 'Маршрут не найден',
          },
        };
      }
    } catch (error) {
      let mapping;
      if (error.status === 413 || error.code === 'entity.too.large') {
        mapping = {
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Размер тела запроса превышает лимит',
        };
      } else if (error instanceof AppError) {
        mapping = mapMongoErrorToHttp(error);
      } else if (error.status === 400) {
        mapping = {
          status: 400,
          code: 'BAD_REQUEST',
          message: 'Некорректный запрос или JSON',
        };
      } else {
        mapping = mapMongoErrorToHttp(error);
      }
      ctx.status = mapping.status;
      const payload = {
        error: {
          code: mapping.code,
          message: mapping.message,
        },
      };
      if (error.name && error.name.startsWith('Mongo') && mapping.status !== 500) {
        payload.error.mongoError = error.name;
      }
      if (error.code && !(error instanceof AppError) && mapping.status !== 500) {
        payload.error.mongoCode = error.code;
      }
      if (error.transaction) {
        payload.transaction = error.transaction;
      }
      ctx.body = payload;
      if (mapping.status >= 500) {
        log(`[ERROR] ${error.stack || error.message}`);
      }
    }
  };
}

module.exports = { createErrorHandler };
