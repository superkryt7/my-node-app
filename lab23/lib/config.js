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

function envBool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return !['0', 'false', 'no', 'off'].includes(String(raw).toLowerCase());
}

function buildMongoUri(options = {}) {
  const {
    host = 'localhost',
    port = 27017,
    user = '',
    password = '',
    database = 'lab23_478',
    authSource = database,
    replicaSet = 'rs0',
    directConnection = false,
  } = options;
  const auth = user
    ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`
    : '';
  const params = new URLSearchParams();
  if (authSource) params.set('authSource', authSource);
  if (replicaSet && !directConnection) params.set('replicaSet', replicaSet);
  if (directConnection) params.set('directConnection', 'true');
  const query = params.toString();
  return `mongodb://${auth}${host}:${port}/${database}${query ? `?${query}` : ''}`;
}

function getMongoConfig(overrides = {}) {
  const base = {
    host: process.env.MONGO_HOST || 'localhost',
    port: envInt('MONGO_PORT', 27017),
    user: process.env.MONGO_USER || 'student',
    password: process.env.MONGO_PASSWORD || '',
    database: process.env.MONGO_DB || 'lab23_478',
    replicaSet: process.env.MONGO_REPLICA_SET || 'rs0',
    authSource: process.env.MONGO_AUTH_SOURCE || process.env.MONGO_DB || 'lab23_478',
    directConnection: false,
    maxPoolSize: envInt('MONGO_MAX_POOL_SIZE', 10),
    minPoolSize: envInt('MONGO_MIN_POOL_SIZE', 0),
    serverSelectionTimeoutMS: envInt('MONGO_SERVER_SELECTION_TIMEOUT_MS', 5000),
    heartbeatFrequencyMS: envInt('MONGO_HEARTBEAT_FREQUENCY_MS', 10000),
    retryWrites: envBool('MONGO_RETRY_WRITES', true),
    readPreference: process.env.MONGO_READ_PREFERENCE || 'primary',
  };
  const config = { ...base, ...overrides };
  if (!config.uri) config.uri = buildMongoUri(config);
  return config;
}

function getClientOptions(config = {}) {
  return {
    appName: 'lab23-478',
    maxPoolSize: config.maxPoolSize,
    minPoolSize: config.minPoolSize,
    serverSelectionTimeoutMS: config.serverSelectionTimeoutMS,
    heartbeatFrequencyMS: config.heartbeatFrequencyMS,
    retryWrites: config.retryWrites,
    readPreference: config.readPreference,
  };
}

function getAdminMongoConfig(overrides = {}) {
  return getMongoConfig({
    user: process.env.MONGO_ADMIN_USER || '',
    password: process.env.MONGO_ADMIN_PASSWORD || '',
    database: 'admin',
    authSource: 'admin',
    replicaSet: null,
    directConnection: true,
    ...overrides,
  });
}

function getAppConfig() {
  return {
    port: envInt('PORT', 3000),
    wsPort: envInt('WS_PORT', 3001),
    cacheTtlMs: envInt('CACHE_TTL_MS', 60000),
    bodyLimit: process.env.BODY_LIMIT || '100kb',
    group: process.env.STUDENT_GROUP || '478',
    mongo: getMongoConfig(),
  };
}

module.exports = {
  envPath,
  envInt,
  envBool,
  buildMongoUri,
  getMongoConfig,
  getClientOptions,
  getAdminMongoConfig,
  getAppConfig,
};
