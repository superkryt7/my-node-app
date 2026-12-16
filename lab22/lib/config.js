'use strict';

const path = require('path');
const dotenv = require('dotenv');

const envPath = path.resolve(__dirname, '../../.env');
dotenv.config({ path: envPath, quiet: true });

function envInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function getDbConfig(overrides = {}) {
  const config = {
    host: process.env.DB_HOST || 'localhost',
    port: envInt('DB_PORT', 3306),
    user: process.env.DB_USER || 'student',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'lab22_478',
    waitForConnections: true,
    connectionLimit: envInt('DB_POOL_LIMIT', 10),
    queueLimit: 0,
    decimalNumbers: true,
    charset: 'utf8mb4',
    connectTimeout: envInt('DB_CONNECT_TIMEOUT_MS', 5000),
  };
  return { ...config, ...overrides };
}

function getAppConfig() {
  return {
    port: envInt('PORT', 3000),
    cacheTtlMs: envInt('CACHE_TTL_MS', 60000),
    bodyLimit: process.env.BODY_LIMIT || '100kb',
    group: process.env.STUDENT_GROUP || '478',
    db: getDbConfig(),
  };
}

module.exports = { envPath, envInt, getDbConfig, getAppConfig };
