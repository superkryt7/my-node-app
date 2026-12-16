'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const fs = require('node:fs');

const { start, MIDDLEWARE_NAMES } = require('../task5/http-advanced');
const { GROUP } = require('../lib/common');

/** Запускает сервер на свободных портах и закрывает его после теста. */
async function withApp(run) {
  const app = await start({ port: 0, httpsPort: 0, silent: true, logFile: null });
  try {
    return await run(app, `http://127.0.0.1:${app.port}`);
  } finally {
    await app.close();
  }
}

/** Декодирует значение заголовка X-Group из latin1 в UTF-8. */
function decodeGroup(value) {
  return Buffer.from(value, 'latin1').toString('utf8');
}

/** Выполняет HTTPS-запрос с самоподписанным сертификатом. */
function httpsGet(port, path) {
  return new Promise((resolve, reject) => {
    https.get({ host: '127.0.0.1', port, path, rejectUnauthorized: false }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    }).on('error', reject);
  });
}

test('middleware выполняются по цепочке и видны в заголовке', async () => {
  await withApp(async (_app, base) => {
    const response = await fetch(`${base}/health`);
    await response.text();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-middleware'), MIDDLEWARE_NAMES.join(' -> '));
    assert.equal(decodeGroup(response.headers.get('x-group')), GROUP);
    assert.equal(response.headers.get('x-protocol'), 'http');
  });
});

test('GET /middleware перечисляет цепочку middleware', async () => {
  await withApp(async (_app, base) => {
    const response = await fetch(`${base}/middleware`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(data.middleware, MIDDLEWARE_NAMES);
    assert.equal(data.chain, MIDDLEWARE_NAMES.join(' -> '));
  });
});

test('статика отдаётся с правильным MIME-типом', async () => {
  await withApp(async (_app, base) => {
    const html = await fetch(`${base}/static/index.html`);
    const css = await fetch(`${base}/static/style.css`);
    const json = await fetch(`${base}/static/data.json`);

    assert.equal(html.status, 200);
    assert.match(html.headers.get('content-type'), /text\/html/);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);
    assert.equal(json.status, 200);
    assert.match(json.headers.get('content-type'), /application\/json/);
    assert.match(await html.text(), /лабораторная работа №20/i);
  });
});

test('статический файл отдаёт 304 по If-None-Match', async () => {
  await withApp(async (_app, base) => {
    const first = await fetch(`${base}/static/style.css`);
    await first.text();
    const etag = first.headers.get('etag');

    assert.ok(etag);
    assert.equal(first.headers.get('cache-control'), 'max-age=60');

    const second = await fetch(`${base}/static/style.css`, {
      headers: { 'if-none-match': etag },
    });

    assert.equal(second.status, 304);
    assert.equal(await second.text(), '');
  });
});

test('статический файл отдаёт 304 по If-None-Match без кавычек', async () => {
  await withApp(async (_app, base) => {
    const first = await fetch(`${base}/static/app.js`);
    await first.text();
    const etag = first.headers.get('etag').replace(/"/g, '');

    const second = await fetch(`${base}/static/app.js`, {
      headers: { 'if-none-match': etag },
    });

    assert.equal(second.status, 304);
  });
});

test('статический файл отдаёт 304 по If-Modified-Since', async () => {
  await withApp(async (_app, base) => {
    const first = await fetch(`${base}/static/index.html`);
    await first.text();
    const lastModified = first.headers.get('last-modified');

    assert.ok(lastModified);

    const second = await fetch(`${base}/static/index.html`, {
      headers: { 'if-modified-since': lastModified },
    });

    assert.equal(second.status, 304);
  });
});

test('защита от path traversal отвечает 403', async () => {
  await withApp(async (_app, base) => {
    const response = await fetch(`${base}/static/%2e%2e%2fsecret.txt`);
    const body = await response.text();

    assert.equal(response.status, 403);
    assert.match(body, /Выход за пределы каталога статики запрещён/);
    assert.doesNotMatch(body, /Если сервер вернул/);
  });
});

test('несуществующий статический файл отдаёт 404', async () => {
  await withApp(async (_app, base) => {
    const response = await fetch(`${base}/static/missing.txt`);

    assert.equal(response.status, 404);
    assert.match(await response.text(), /404 Not Found/);
  });
});

test('POST на статику отвечает 405', async () => {
  await withApp(async (_app, base) => {
    const response = await fetch(`${base}/static/index.html`, { method: 'POST' });

    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET, HEAD');
  });
});

test('GET-ответ кэшируется: MISS, затем HIT', async () => {
  await withApp(async (_app, base) => {
    const first = await fetch(`${base}/`);
    await first.text();
    const second = await fetch(`${base}/`);
    const body = await second.text();

    assert.equal(first.headers.get('x-cache'), 'MISS');
    assert.equal(second.headers.get('x-cache'), 'HIT');
    assert.equal(first.headers.get('cache-control'), 'max-age=60');
    assert.match(body, new RegExp(GROUP));
  });
});

test('изменение данных инвалидирует кэш /api/data', async () => {
  await withApp(async (_app, base) => {
    const first = await fetch(`${base}/api/data`);
    const firstData = await first.json();

    const second = await fetch(`${base}/api/data`);
    await second.text();

    assert.equal(first.headers.get('x-cache'), 'MISS');
    assert.equal(second.headers.get('x-cache'), 'HIT');

    const update = await fetch(`${base}/api/data`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ add: { name: 'Новый студент' } }),
    });
    const updated = await update.json();

    assert.equal(update.status, 200);
    assert.equal(updated.version, firstData.version + 1);
    assert.equal(updated.items.length, firstData.items.length + 1);

    const third = await fetch(`${base}/api/data`);
    const thirdData = await third.json();

    assert.equal(third.headers.get('x-cache'), 'MISS');
    assert.equal(thirdData.version, updated.version);
  });
});

test('метрики считают запросы по методам и статусам', async () => {
  await withApp(async (_app, base) => {
    await fetch(`${base}/health`);
    await fetch(`${base}/nope`);

    const response = await fetch(`${base}/metrics`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.group, GROUP);
    assert.ok(data.total >= 2);
    assert.ok(data.byMethod.GET >= 2);
    assert.ok(data.byStatus['200'] >= 1);
    assert.ok(data.byStatus['404'] >= 1);
    assert.ok(Number.isInteger(data.uptime));
    assert.ok(data.cache);
  });
});

test('GET /stream отдаёт файл целиком через pipe', async () => {
  await withApp(async (app, base) => {
    const expected = fs.statSync(app.streamFile).size;
    const response = await fetch(`${base}/stream`);
    const body = Buffer.from(await response.arrayBuffer());

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/octet-stream');
    assert.equal(Number(response.headers.get('content-length')), expected);
    assert.equal(body.length, expected);
  });
});

test('HTTPS-сервер отвечает и помечает протокол', async () => {
  await withApp(async (app) => {
    assert.ok(app.httpsPort);

    const response = await httpsGet(app.httpsPort, '/');
    const health = await httpsGet(app.httpsPort, '/health');

    assert.equal(response.status, 200);
    assert.equal(response.headers['x-protocol'], 'https');
    assert.match(response.body, /HTTPS работает!/);
    assert.equal(decodeGroup(response.headers['x-group']), GROUP);
    assert.equal(health.status, 200);
  });
});

test('ошибка в маршруте перехватывается middleware и даёт 500', async () => {
  await withApp(async (_app, base) => {
    const response = await fetch(`${base}/api/boom`);
    const data = await response.json();

    assert.equal(response.status, 500);
    assert.equal(data.error, 'Internal Server Error');
    assert.match(data.message, /Демонстрационная ошибка/);
    assert.equal(data.group, GROUP);
  });
});

test('неизвестный путь отдаёт 404 с HTML', async () => {
  await withApp(async (_app, base) => {
    const response = await fetch(`${base}/nope`);
    const body = await response.text();

    assert.equal(response.status, 404);
    assert.match(body, /404 Not Found/);
    assert.match(body, /\/nope/);
  });
});
