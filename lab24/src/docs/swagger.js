'use strict';

const path = require('path');
const swaggerJsdoc = require('swagger-jsdoc');

const definition = {
  openapi: '3.0.3',
  info: {
    title: 'REST API пользователей — лабораторная работа №24 (группа 478)',
    version: '1.0.0',
    description:
      'REST API для работы с пользователями на Koa.js и MongoDB: CRUD, пагинация, фильтрация, сортировка, текстовый поиск, агрегации, экспорт CSV, JWT-аутентификация, роли, безопасность, метрики Prometheus.',
  },
  servers: [{ url: 'http://localhost:3000', description: 'Локальный сервер' }],
  tags: [
    { name: 'Users', description: 'Пользователи' },
    { name: 'Auth', description: 'Аутентификация и JWT' },
    { name: 'Admin', description: 'Администрирование (роль admin)' },
    { name: 'Monitoring', description: 'Мониторинг и документация' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          _id: { type: 'string', example: '6b22a5a1c0f1d2e3f4a5b6c7' },
          name: { type: 'string', example: 'Иван Иванов' },
          email: { type: 'string', format: 'email', example: 'ivan.ivanov@student.example' },
          group_name: { type: 'string', example: '478' },
          age: { type: 'integer', example: 20 },
          course: { type: 'integer', example: 2 },
          role: { type: 'string', enum: ['user', 'admin', 'moderator'], example: 'user' },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
          avatar: { type: 'string', example: '/uploads/avatars/6b22a5a1c0f1d2e3f4a5b6c7-1700000000000.png' },
        },
      },
      Pagination: {
        type: 'object',
        properties: {
          total: { type: 'integer', example: 100 },
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 10 },
          pages: { type: 'integer', example: 10 },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string', example: 'Validation failed' },
          status: { type: 'integer', example: 400 },
          details: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string', example: 'email' },
                message: { type: 'string', example: 'неверный формат' },
              },
            },
          },
        },
      },
      AuthTokens: {
        type: 'object',
        properties: {
          accessToken: { type: 'string' },
          refreshToken: { type: 'string' },
          expiresIn: { type: 'integer', example: 900 },
        },
      },
    },
  },
};

function buildSwaggerSpec(apis) {
  const defaultApis = [path.join(__dirname, '../controllers/*.js').replace(/\\/g, '/')];
  return swaggerJsdoc({
    definition,
    apis: apis || defaultApis,
  });
}

let cachedSpec = null;

function getSwaggerSpec() {
  if (!cachedSpec) cachedSpec = buildSwaggerSpec();
  return cachedSpec;
}

module.exports = {
  buildSwaggerSpec,
  getSwaggerSpec,
  definition,
};
