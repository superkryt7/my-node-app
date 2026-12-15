'use strict';

const mysql = require('mysql2/promise');
const config = require('./index');

function createPool(overrides = {}) {
  return mysql.createPool({
    ...config.db,
    waitForConnections: true,
    queueLimit: 0,
    decimalNumbers: true,
    charset: 'utf8mb4',
    ...overrides,
  });
}

module.exports = { createPool };
