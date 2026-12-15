'use strict';

const { getDbConfig } = require('../lib/config');
const { createConnection, createPool, getConnectionInfo } = require('../lib/database');
const { describeConnectionError } = require('../lib/errors');

async function runSingleConnection(overrides = {}) {
  const connection = await createConnection(overrides);
  try {
    const info = await getConnectionInfo(connection);
    return { ...info, closed: true };
  } finally {
    await connection.end();
  }
}

async function runPoolConnection(overrides = {}) {
  const pool = await createPool(overrides);
  try {
    const info = await getConnectionInfo(pool);
    const limit = pool.pool.config.connectionLimit;
    const [rows] = await pool.query('SELECT 1 AS ok');
    return { ...info, limit, reusedValue: Number(rows[0].ok), reused: true };
  } finally {
    await pool.end();
  }
}

function printSingleSummary(info, log = console.log) {
  log('=== Одиночное соединение ===');
  log('✔ Подключение установлено');
  log(`Версия MySQL: ${info.version}`);
  log(`Текущая БД: ${info.databaseName}`);
  log(`Пользователь: ${info.user}`);
  log('✖ Соединение закрыто');
}

function printPoolSummary(info, log = console.log) {
  log('=== Пул соединений ===');
  log(`✔ Пул создан (лимит: ${info.limit})`);
  log(`Версия MySQL: ${info.version}`);
  log(`Текущая БД: ${info.databaseName}`);
  log(`Пользователь: ${info.user}`);
  log(`Соединений в пуле: ${info.limit}`);
  log(`Повторный запрос через пул: ✔ (SELECT 1 = ${info.reusedValue})`);
  log('✔ Пул готов к работе');
}

async function main() {
  const config = getDbConfig();
  try {
    const single = await runSingleConnection();
    printSingleSummary(single);
    const pool = await runPoolConnection();
    printPoolSummary(pool);
  } catch (error) {
    console.error(describeConnectionError(error, config));
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  runSingleConnection,
  runPoolConnection,
  printSingleSummary,
  printPoolSummary,
  main,
};
