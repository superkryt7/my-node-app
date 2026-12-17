'use strict';

const os = require('os');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });

const ALLOWED_GROUPS = ['478', '479', '480', '481', '482'];

function envInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function envList(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const items = raw.split(',').map((item) => item.trim()).filter(Boolean);
  return items.length > 0 ? items : fallback;
}

function buildMongoUri(options = {}) {
  const {
    host = 'localhost',
    port = 27017,
    user = '',
    password = '',
    database = 'lab24_478',
    authSource = database,
    replicaSet = 'rs0',
  } = options;
  const auth = user ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@` : '';
  const params = new URLSearchParams();
  if (authSource) params.set('authSource', authSource);
  if (replicaSet) params.set('replicaSet', replicaSet);
  const query = params.toString();
  return `mongodb://${auth}${host}:${port}/${database}${query ? `?${query}` : ''}`;
}

function getConfig(overrides = {}) {
  const database = process.env.LAB24_MONGO_DB || 'lab24_478';
  const replicaSet = process.env.MONGO_REPLICA_SET === undefined ? 'rs0' : process.env.MONGO_REPLICA_SET;
  const mongo = {
    host: process.env.MONGO_HOST || 'localhost',
    port: envInt('MONGO_PORT', 27017),
    user: process.env.MONGO_USER || 'student',
    password: process.env.MONGO_PASSWORD || 'student478pass',
    database,
    authSource: process.env.LAB24_MONGO_AUTH_SOURCE || process.env.MONGO_AUTH_SOURCE || database,
    replicaSet,
    maxPoolSize: envInt('MONGO_MAX_POOL_SIZE', 10),
    serverSelectionTimeoutMS: envInt('MONGO_SERVER_SELECTION_TIMEOUT_MS', 5000),
  };
  if (overrides.mongo) Object.assign(mongo, overrides.mongo);
  mongo.uri = overrides.uri || overrides.mongoUri || process.env.LAB24_MONGODB_URI || buildMongoUri(mongo);

  const config = {
    port: envInt('PORT', 3000),
    wsPort: envInt('WS_PORT', 3001),
    group: process.env.STUDENT_GROUP || '478',
    allowedGroups: ALLOWED_GROUPS,
    bodyLimit: process.env.BODY_LIMIT || '100kb',
    logsDir: path.resolve(__dirname, '../../logs'),
    uploadsDir: path.resolve(process.env.LAB24_UPLOADS_DIR || path.resolve(__dirname, '../../uploads')),
    https: {
      keyPath: process.env.HTTPS_KEY_PATH || '',
      certPath: process.env.HTTPS_CERT_PATH || '',
    },
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: envInt('SMTP_PORT', 587),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER || '',
      password: process.env.SMTP_PASSWORD || '',
      from: process.env.SMTP_FROM || 'no-reply@student.example',
    },
    mongo,
    jwt: {
      accessSecret: process.env.JWT_ACCESS_SECRET || 'lab24_478_access_secret_development',
      refreshSecret: process.env.JWT_REFRESH_SECRET || 'lab24_478_refresh_secret_development',
      accessTtlSeconds: envInt('JWT_ACCESS_TTL_SECONDS', 900),
      refreshTtlSeconds: envInt('JWT_REFRESH_TTL_SECONDS', 7 * 24 * 60 * 60),
      algorithm: 'HS256',
    },
    bcryptRounds: envInt('BCRYPT_ROUNDS', 10),
    rateLimit: {
      windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60000),
      max: envInt('RATE_LIMIT_MAX', 100),
    },
    corsOrigins: envList('CORS_ORIGINS', [
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:5173',
    ]),
  };

  if (overrides.port !== undefined) config.port = overrides.port;
  if (overrides.wsPort !== undefined) config.wsPort = overrides.wsPort;
  if (overrides.group !== undefined) config.group = overrides.group;
  if (overrides.bcryptRounds !== undefined) config.bcryptRounds = overrides.bcryptRounds;
  if (overrides.logsDir !== undefined) config.logsDir = overrides.logsDir;
  if (overrides.uploadsDir !== undefined) config.uploadsDir = overrides.uploadsDir;
  if (overrides.jwt) Object.assign(config.jwt, overrides.jwt);
  if (overrides.rateLimit) Object.assign(config.rateLimit, overrides.rateLimit);
  if (overrides.corsOrigins) config.corsOrigins = overrides.corsOrigins;
  return config;
}

function getClientOptions(config = getConfig()) {
  return {
    appName: 'lab24-478',
    maxPoolSize: config.mongo.maxPoolSize,
    serverSelectionTimeoutMS: config.mongo.serverSelectionTimeoutMS,
    // Явный os-адаптер: драйвер MongoDB 7.x по умолчанию загружает его через import('os'),
    // что недоступно в песочнице Jest без --experimental-vm-modules.
    runtimeAdapters: { os },
  };
}

module.exports = {
  ALLOWED_GROUPS,
  envInt,
  envList,
  buildMongoUri,
  getConfig,
  getClientOptions,
};
