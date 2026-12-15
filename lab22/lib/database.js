'use strict';

const mysql = require('mysql2');
const mysqlPromise = require('mysql2/promise');
const { getDbConfig } = require('./config');

function createConnection(overrides = {}) {
  return mysqlPromise.createConnection(getDbConfig(overrides));
}

function createPool(overrides = {}) {
  return mysqlPromise.createPool(getDbConfig(overrides));
}

function createRawPool(overrides = {}) {
  return mysql.createPool(getDbConfig(overrides));
}

async function getConnectionInfo(connection) {
  const [rows] = await connection.query(
    'SELECT VERSION() AS version, DATABASE() AS databaseName, CURRENT_USER() AS user'
  );
  return rows[0];
}

module.exports = {
  createConnection,
  createPool,
  createRawPool,
  getConnectionInfo,
};
