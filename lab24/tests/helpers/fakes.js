'use strict';

const os = require('os');
const path = require('path');

function createFakeLogger() {
  return {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
}

function createFakeUserModel(overrides = {}) {
  const baseUser = {
    _id: '507f1f77bcf86cd799439011',
    name: 'Иван Иванов',
    email: 'ivan@student.example',
    group_name: '478',
    age: 20,
    course: 2,
    role: 'user',
    passwordHash: null,
    refreshTokens: [],
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    deleted_at: null,
  };
  const defaults = {
    findByEmail: jest.fn(async () => null),
    create: jest.fn(async (data) => ({ ...baseUser, ...data })),
    findAll: jest.fn(async () => []),
    count: jest.fn(async () => 0),
    findById: jest.fn(async () => ({ ...baseUser })),
    update: jest.fn(async (id, data) => ({ ...baseUser, _id: id, ...data })),
    delete: jest.fn(async () => ({ ...baseUser, deleted_at: new Date('2026-01-02T00:00:00.000Z') })),
    search: jest.fn(async () => []),
    getStats: jest.fn(async () => ({ total: 0, averageAge: 0, byGroup: {}, byCourse: {} })),
    addRefreshToken: jest.fn(async () => ({ modifiedCount: 1 })),
    hasRefreshToken: jest.fn(async () => true),
    removeRefreshToken: jest.fn(async () => ({ modifiedCount: 1 })),
    removeAllRefreshTokens: jest.fn(async () => ({ modifiedCount: 1 })),
  };
  return { ...defaults, ...overrides };
}

function createFakeBcrypt() {
  return {
    hash: jest.fn(async (password, rounds) => `hash:${rounds}:${password}`),
    compare: jest.fn(async (password, hash) => hash === `hash:10:${password}`),
  };
}

function createFakeNotifications() {
  return {
    sendEmail: jest.fn(async (to, subject) => ({ to, subject, delivered: true })),
    notify: jest.fn((type, data) => ({ type, data, at: new Date().toISOString() })),
  };
}

function createFakeTokenService() {
  return {
    issueTokenPair: jest.fn(async () => ({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 900,
      jti: 'jti-1',
    })),
    verifyRefreshToken: jest.fn(() => ({
      userId: '507f1f77bcf86cd799439011',
      email: 'ivan@student.example',
      role: 'user',
      jti: 'jti-1',
      type: 'refresh',
    })),
    decodeToken: jest.fn(() => ({
      userId: '507f1f77bcf86cd799439011',
      email: 'ivan@student.example',
      jti: 'jti-1',
    })),
    verifyAccessToken: jest.fn(() => ({
      userId: '507f1f77bcf86cd799439011',
      email: 'ivan@student.example',
      role: 'user',
      type: 'access',
    })),
  };
}

function createFakeFs() {
  return {
    promises: {
      mkdir: jest.fn(async () => undefined),
      writeFile: jest.fn(async () => undefined),
      unlink: jest.fn(async () => undefined),
    },
    createReadStream: jest.fn(() => ({})),
    promisesStat: jest.fn(async () => ({ isFile: () => true, size: 4 })),
  };
}

function getUnitConfig(overrides = {}) {
  const { getConfig } = require('../../src/config');
  return getConfig({
    uploadsDir: path.join(os.tmpdir(), 'lab24-unit-uploads'),
    ...overrides,
  });
}

const BASE_USER = {
  _id: '507f1f77bcf86cd799439011',
  name: 'Иван Иванов',
  email: 'ivan@student.example',
  group_name: '478',
  age: 20,
  course: 2,
  role: 'user',
  passwordHash: 'hash:10:secret123',
  refreshTokens: [],
  created_at: new Date('2026-01-01T00:00:00.000Z'),
  updated_at: new Date('2026-01-01T00:00:00.000Z'),
  deleted_at: null,
};

module.exports = {
  BASE_USER,
  createFakeLogger,
  createFakeUserModel,
  createFakeBcrypt,
  createFakeNotifications,
  createFakeTokenService,
  createFakeFs,
  getUnitConfig,
};
