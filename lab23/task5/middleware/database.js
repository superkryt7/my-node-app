'use strict';

const { formatTimestamp, GROUP } = require('../../lib/common');

function createDatabaseMiddleware(db) {
  return async function databaseMiddleware(ctx, next) {
    ctx.db = db;
    await next();
  };
}

function createInstrumentedDb(db, options = {}) {
  const { metrics = null, log = console.log, group = GROUP } = options;

  function logOperation(operation, collection, durationMs, error) {
    const suffix = error ? ` ERROR ${error.code || error.name || error.message}` : '';
    log(
      `[${formatTimestamp()}] [${group}] ${operation} ${collection} ` +
      `(${durationMs.toFixed(1)}ms)${suffix}`,
    );
  }

  async function run(operation, collection, executor) {
    const started = process.hrtime.bigint();
    try {
      const result = await executor();
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      if (metrics) metrics.recordQuery(operation, durationMs, false);
      logOperation(operation, collection, durationMs, null);
      return result;
    } catch (error) {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      if (metrics) metrics.recordQuery(operation, durationMs, true);
      logOperation(operation, collection, durationMs, error);
      throw error;
    }
  }

  function buildCursor(collection, filter, options) {
    let cursor = collection.find(filter, { projection: options.projection });
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.skip) cursor = cursor.skip(options.skip);
    if (options.limit) cursor = cursor.limit(options.limit);
    if (options.hint) cursor = cursor.hint(options.hint);
    return cursor;
  }

  return {
    raw: db,
    client: db.client,
    collection: (name) => db.collection(name),
    listCollections: (...args) => db.listCollections(...args),
    command: (...args) => db.command(...args),
    find: (name, filter = {}, options = {}) => run(
      'find',
      name,
      () => buildCursor(db.collection(name), filter, options).toArray(),
    ),
    findOne: (name, filter = {}, options = {}) => run(
      'findOne',
      name,
      () => db.collection(name).findOne(filter, options),
    ),
    insertOne: (name, document, options = {}) => run(
      'insertOne',
      name,
      () => db.collection(name).insertOne(document, options),
    ),
    insertMany: (name, documents, options = {}) => run(
      'insertMany',
      name,
      () => db.collection(name).insertMany(documents, options),
    ),
    updateOne: (name, filter, update, options = {}) => run(
      'updateOne',
      name,
      () => db.collection(name).updateOne(filter, update, options),
    ),
    updateMany: (name, filter, update, options = {}) => run(
      'updateMany',
      name,
      () => db.collection(name).updateMany(filter, update, options),
    ),
    deleteOne: (name, filter, options = {}) => run(
      'deleteOne',
      name,
      () => db.collection(name).deleteOne(filter, options),
    ),
    deleteMany: (name, filter, options = {}) => run(
      'deleteMany',
      name,
      () => db.collection(name).deleteMany(filter, options),
    ),
    countDocuments: (name, filter = {}, options = {}) => run(
      'countDocuments',
      name,
      () => db.collection(name).countDocuments(filter, options),
    ),
    aggregate: (name, pipeline, options = {}) => run(
      'aggregate',
      name,
      () => db.collection(name).aggregate(pipeline, options).toArray(),
    ),
    watch: (name, pipeline = [], options = {}) => db.collection(name).watch(pipeline, options),
  };
}

module.exports = { createDatabaseMiddleware, createInstrumentedDb };
