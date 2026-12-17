'use strict';

const { ensureValid } = require('../utils/validation');

function validationMiddleware(schema, source = 'body') {
  return async function validateRequest(ctx, next) {
    const raw = source === 'query' ? ctx.query : (ctx.request.body === undefined ? {} : ctx.request.body);
    const value = ensureValid(schema, raw, source === 'query' ? 'query' : 'body');
    if (source === 'query') ctx.state.validatedQuery = value;
    else ctx.state.validatedBody = value;
    await next();
  };
}

const validateBody = (schema) => validationMiddleware(schema, 'body');
const validateQuery = (schema) => validationMiddleware(schema, 'query');

module.exports = {
  validationMiddleware,
  validateBody,
  validateQuery,
};
