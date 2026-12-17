'use strict';

function groupHeaderMiddleware(group = '478') {
  return async function groupHeader(ctx, next) {
    ctx.set('X-Group', group);
    ctx.state.group = group;
    await next();
  };
}

module.exports = groupHeaderMiddleware;
