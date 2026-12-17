'use strict';

const fs = require('fs');
const path = require('path');
const winston = require('winston');

const logsDir = path.resolve(__dirname, '../../logs');
const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.JEST_WORKER_ID);

const timestampFormat = winston.format.timestamp({
  format: () => new Date().toISOString().slice(0, 19).replace('T', ' '),
});

const consoleFormat = winston.format.printf((info) => {
  const meta = {};
  for (const key of Object.keys(info)) {
    if (!['level', 'message', 'timestamp', 'service', 'splat'].includes(key)) meta[key] = info[key];
  }
  const keys = Object.keys(meta).filter((key) => meta[key] !== undefined);
  const suffix = keys.length > 0 ? ` ${JSON.stringify(Object.fromEntries(keys.map((key) => [key, meta[key]])))}` : '';
  return `[${info.timestamp}] ${info.message}${suffix}`;
});

const jsonFormat = winston.format.combine(
  winston.format.errors({ stack: true }),
  winston.format.timestamp(),
  winston.format.json(),
);

function createAppLogger() {
  if (isTest) {
    return winston.createLogger({ level: 'silent', silent: true, transports: [new winston.transports.Console({ silent: true })] });
  }
  fs.mkdirSync(logsDir, { recursive: true });
  return winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    transports: [
      new winston.transports.Console({ format: winston.format.combine(timestampFormat, consoleFormat) }),
      new winston.transports.File({
        filename: path.join(logsDir, 'server.log'),
        format: winston.format.combine(timestampFormat, consoleFormat),
      }),
      new winston.transports.File({
        filename: path.join(logsDir, 'app.log'),
        format: jsonFormat,
      }),
    ],
  });
}

function createAuthLogger() {
  if (isTest) {
    return winston.createLogger({ level: 'silent', silent: true, transports: [new winston.transports.Console({ silent: true })] });
  }
  fs.mkdirSync(logsDir, { recursive: true });
  return winston.createLogger({
    level: 'info',
    transports: [
      new winston.transports.File({
        filename: path.join(logsDir, 'auth.log'),
        format: jsonFormat,
      }),
    ],
  });
}

const logger = createAppLogger();
const authLogger = createAuthLogger();

module.exports = {
  logger,
  authLogger,
  logsDir,
  isTest,
};
