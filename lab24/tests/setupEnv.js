'use strict';

const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.STUDENT_GROUP = '478';
process.env.LAB24_MONGO_DB = 'lab24_478_test';
process.env.JWT_ACCESS_SECRET = 'lab24_test_access_secret_478';
process.env.JWT_REFRESH_SECRET = 'lab24_test_refresh_secret_478';
process.env.JWT_ACCESS_TTL_SECONDS = '900';
process.env.JWT_REFRESH_TTL_SECONDS = '604800';
process.env.BCRYPT_ROUNDS = '10';
process.env.LAB24_UPLOADS_DIR = path.join(os.tmpdir(), 'lab24-test-uploads');
process.env.CORS_ORIGINS = 'http://localhost:3000,http://localhost:3001,http://localhost:5173';
process.env.SMTP_HOST = '';
