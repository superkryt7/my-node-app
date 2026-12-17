'use strict';

function dbMiddleware(db, client = null) {
  return async function injectDb(ctx, next) {
    ctx.db = db;
    ctx.mongoClient = client || (db && db.client) || null;
    ctx.state.db = db;
    await next();
  };
}

module.exports = dbMiddleware;
