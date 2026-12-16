'use strict';

const mysql = require('mysql2');
const { formatTimestamp, GROUP } = require('../../lib/common');

function createDatabaseMiddleware(db) {
  return async function databaseMiddleware(ctx, next) {
    ctx.db = db;
    await next();
  };
}

function createInstrumentedDb(pool, options = {}) {
  const { metrics = null, log = console.log, group = GROUP } = options;

  function renderSql(sql, params) {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    if (!params || params.length === 0) return text;
    try {
      return mysql.format(String(sql), params).replace(/\s+/g, ' ').trim();
    } catch (error) {
      return text;
    }
  }

  function logQuery(sql, params, durationMs, error) {
    const suffix = error ? ` ERROR ${error.code || error.message}` : '';
    log(`[${formatTimestamp()}] [${group}] ${renderSql(sql, params)} (${durationMs.toFixed(1)}ms)${suffix}`);
  }

  async function run(executor, sql, params) {
    const started = process.hrtime.bigint();
    try {
      const result = params === undefined ? await executor(sql) : await executor(sql, params);
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      if (metrics) metrics.recordQuery(durationMs, false);
      logQuery(sql, params, durationMs, null);
      return result;
    } catch (error) {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      if (metrics) metrics.recordQuery(durationMs, true);
      logQuery(sql, params, durationMs, error);
      throw error;
    }
  }

  function instrumentConnection(rawConnection) {
    return {
      query: (sql, params) => run(rawConnection.query.bind(rawConnection), sql, params),
      execute: (sql, params) => run(rawConnection.execute.bind(rawConnection), sql, params),
      async beginTransaction() {
        log(`[${formatTimestamp()}] [${group}] BEGIN TRANSACTION`);
        return rawConnection.beginTransaction();
      },
      async commit() {
        log(`[${formatTimestamp()}] [${group}] COMMIT`);
        return rawConnection.commit();
      },
      async rollback() {
        log(`[${formatTimestamp()}] [${group}] ROLLBACK`);
        return rawConnection.rollback();
      },
      release() {
        rawConnection.release();
      },
    };
  }

  return {
    raw: pool,
    query: (sql, params) => run(pool.query.bind(pool), sql, params),
    execute: (sql, params) => run(pool.execute.bind(pool), sql, params),
    async getConnection() {
      const rawConnection = await pool.getConnection();
      return instrumentConnection(rawConnection);
    },
    end: () => pool.end(),
  };
}

module.exports = { createDatabaseMiddleware, createInstrumentedDb };
