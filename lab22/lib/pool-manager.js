'use strict';

const mysql = require('mysql2');
const { getDbConfig } = require('./config');

const CRITICAL_POOL_ERRORS = new Set([
  'PROTOCOL_CONNECTION_LOST',
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
]);

class PoolManager {
  constructor(overrides = {}, options = {}) {
    this.overrides = overrides;
    this.log = options.log || console.log;
    this.createPoolImpl = options.createPoolImpl || ((config) => mysql.createPool(config));
    this.generation = 1;
    this.closed = false;
    this.recreation = null;
    this.rawPool = this._createPool();
    this.promisePool = this.rawPool.promise();
  }

  _createPool() {
    const pool = this.createPoolImpl(getDbConfig(this.overrides));
    pool.on('error', (error) => {
      this.handleError(error);
    });
    return pool;
  }

  handleError(error) {
    const code = error && error.code ? error.code : 'UNKNOWN';
    this.log(`[POOL ERROR] ${code}`);
    if (!CRITICAL_POOL_ERRORS.has(code)) return null;
    if (!this.recreation) {
      this.recreation = this._recreate().finally(() => {
        this.recreation = null;
      });
    }
    return this.recreation;
  }

  async _recreate() {
    this.log('[POOL] Пересоздание пула...');
    const oldPool = this.rawPool;
    try {
      await oldPool.end();
    } catch (error) {
      this.log(`[POOL] Ошибка закрытия старого пула: ${error.message}`);
    }
    if (this.closed) return;
    this.rawPool = this._createPool();
    this.promisePool = this.rawPool.promise();
    this.generation += 1;
    this.log(`[POOL] Пул пересоздан (поколение ${this.generation})`);
  }

  async waitForIdle() {
    if (this.recreation) await this.recreation;
  }

  async query(sql, params) {
    await this.waitForIdle();
    return this.promisePool.query(sql, params);
  }

  async execute(sql, params) {
    await this.waitForIdle();
    return this.promisePool.execute(sql, params);
  }

  async end() {
    this.closed = true;
    await this.waitForIdle();
    await this.rawPool.end();
  }
}

module.exports = { PoolManager, CRITICAL_POOL_ERRORS };
