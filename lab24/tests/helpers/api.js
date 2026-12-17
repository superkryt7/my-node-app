'use strict';

const supertest = require('supertest');
const os = require('os');
const path = require('path');
const { getConfig } = require('../../src/config');
const { createApp } = require('../../src/app');
const { createTestContext } = require('./db');
const { createFakeLogger } = require('./fakes');

async function createTestApp(options = {}) {
  const context = options.context || (await createTestContext(options.prefix || 'api'));
  if (options.seed) {
    const { seedDatabase } = require('../../scripts/seed');
    await seedDatabase(context.db, { bcryptRounds: options.bcryptRounds || 4 });
  }
  const config = getConfig({
    group: options.group || '478',
    uploadsDir: options.uploadsDir || path.join(os.tmpdir(), 'lab24-test-uploads'),
    corsOrigins: options.corsOrigins || ['http://localhost:3000', 'http://localhost:5173'],
    rateLimit: options.rateLimit || { max: 10000, windowMs: 60000 },
    ...(options.config || {}),
  });
  const logger = options.logger || createFakeLogger();
  const app = createApp({
    db: context.db,
    mongoClient: context.client,
    config,
    logger,
    ...(options.appOptions || {}),
  });
  const request = supertest(app.callback());
  return {
    ...context,
    app,
    config,
    logger,
    request,
  };
}

async function login(request, email, password) {
  const response = await request.post('/api/auth/login').send({ email, password });
  return response;
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

module.exports = {
  createTestApp,
  login,
  auth,
};
