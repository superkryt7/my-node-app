'use strict';

const fs = require('fs');
const path = require('path');
const swaggerUiDist = require('swagger-ui-dist');
const { getSwaggerSpec } = require('../docs/swagger');

const SWAGGER_ASSETS = {
  'swagger-ui.css': 'text/css; charset=utf-8',
  'swagger-ui-bundle.js': 'application/javascript; charset=utf-8',
  'swagger-ui-standalone-preset.js': 'application/javascript; charset=utf-8',
  'swagger-ui.css.map': 'application/json; charset=utf-8',
  'swagger-ui-bundle.js.map': 'application/json; charset=utf-8',
  'favicon-32x32.png': 'image/png',
};

function renderSwaggerHtml(title) {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <link rel="stylesheet" href="/api-docs/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="/api-docs/swagger-ui-bundle.js"></script>
  <script src="/api-docs/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: '/api-docs.json',
        dom_id: '#swagger-ui',
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: 'StandaloneLayout',
        deepLinking: true
      });
    };
  </script>
</body>
</html>`;
}

/**
 * @openapi
 * /health:
 *   get:
 *     tags: [Monitoring]
 *     summary: Проверка состояния сервиса и подключения к MongoDB
 *     responses:
 *       200:
 *         description: Сервис работает
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status: { type: string, example: ok }
 *                 uptime: { type: number, example: 3600 }
 *                 db: { type: string, example: connected }
 *                 group: { type: string, example: '478' }
 */
function createMonitoringController(options = {}) {
  const config = options.config;
  const registry = options.registry;
  const specFactory = options.getSpec || getSwaggerSpec;

  async function pingDb(ctx) {
    const db = ctx.db || ctx.state.db;
    if (!db) return false;
    try {
      await db.command({ ping: 1 });
      return true;
    } catch (error) {
      return false;
    }
  }

  async function health(ctx) {
    const connected = await pingDb(ctx);
    ctx.status = connected ? 200 : 503;
    ctx.body = {
      status: connected ? 'ok' : 'degraded',
      uptime: Number(process.uptime().toFixed(2)),
      db: connected ? 'connected' : 'disconnected',
      group: config.group,
      database: config.mongo.database,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * @openapi
   * /ready:
   *   get:
   *     tags: [Monitoring]
   *     summary: Readiness-проверка готовности приложения и БД
   *     responses:
   *       200:
   *         description: Приложение готово принимать запросы
   *       503:
   *         description: Нет подключения к MongoDB
   */
  async function ready(ctx) {
    const connected = await pingDb(ctx);
    if (!connected) {
      ctx.status = 503;
      ctx.body = { status: 'not_ready', db: 'disconnected' };
      return;
    }
    ctx.body = { status: 'ready', db: 'connected' };
  }

  /**
   * @openapi
   * /metrics:
   *   get:
   *     tags: [Monitoring]
   *     summary: Метрики Prometheus (prom-client)
   *     responses:
   *       200:
   *         description: Метрики в текстовом формате Prometheus
   *         content:
   *           text/plain:
   *             schema: { type: string }
   */
  async function metrics(ctx) {
    ctx.set('Content-Type', registry.contentType);
    ctx.body = await registry.metrics();
  }

  function docsJson(ctx) {
    ctx.body = specFactory();
  }

  function docsUi(ctx) {
    ctx.type = 'text/html; charset=utf-8';
    ctx.body = renderSwaggerHtml('Swagger UI — REST API пользователей (ЛР24, группа 478)');
  }

  function docsAsset(ctx) {
    const asset = ctx.params.asset;
    const contentType = SWAGGER_ASSETS[asset];
    if (!contentType) {
      ctx.status = 404;
      ctx.body = { error: 'Asset not found', status: 404 };
      return;
    }
    const filePath = path.join(swaggerUiDist.getAbsoluteFSPath(), asset);
    if (!fs.existsSync(filePath)) {
      ctx.status = 404;
      ctx.body = { error: 'Asset not found', status: 404 };
      return;
    }
    ctx.set('Content-Type', contentType);
    ctx.body = fs.readFileSync(filePath);
  }

  return {
    health,
    ready,
    metrics,
    docsJson,
    docsUi,
    docsAsset,
  };
}

module.exports = {
  createMonitoringController,
  renderSwaggerHtml,
  SWAGGER_ASSETS,
};
