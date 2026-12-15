'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createPool } = require('../task5/config/database');
const {
  runMigrations,
  getAppliedMigrations,
  getMigrationStatus,
  parseMigrationFile,
  parseStatements,
} = require('../task5/scripts/migrate');
const { seedStudents } = require('../task5/scripts/seed');
const { createInstrumentedDb } = require('../task5/middleware/database');
const { MetricsService } = require('../task5/services/metrics-service');
const { CacheService } = require('../task5/services/cache-service');
const { buildApplication } = require('../task5/app');
const { mapMysqlErrorToHttp, ValidationError, NotFoundError } = require('../lib/errors');
const { validateGroupInput } = require('../lib/validation');

let pool;
let db;
let cache;
let metrics;
let instance;
let baseUrl;
let logs;

async function cleanupTestData() {
  await pool.query(
    `DELETE FROM students
     WHERE name LIKE 'Тест API %'
        OR name LIKE 'Тест Откат %'
        OR name LIKE 'Тест Инъекция%'
        OR group_name = '483'`
  );
  await pool.query("DELETE FROM groups WHERE name = '483'");
}

async function api(pathname, options = {}) {
  const init = {
    method: options.method || 'GET',
    headers: { ...(options.headers || {}) },
  };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }
  const response = await fetch(`${baseUrl}${pathname}`, init);
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (error) {
    body = null;
  }
  return { status: response.status, headers: response.headers, body, text };
}

test.before(async () => {
  pool = createPool({ connectionLimit: 5 });
  await runMigrations(pool, { direction: 'up', log: () => {} });
  await cleanupTestData();
  const [[row]] = await pool.query('SELECT COUNT(*) AS total FROM students');
  if (Number(row.total) < 10) await seedStudents(pool);

  logs = [];
  const log = (line) => logs.push(line);
  metrics = new MetricsService();
  db = createInstrumentedDb(pool, { metrics, log, group: '478' });
  cache = new CacheService({ ttlMs: 60000 });
  const built = buildApplication({
    db,
    cache,
    metrics,
    log,
    bodyLimit: '100kb',
    requestLogging: true,
  });
  instance = await new Promise((resolve) => {
    const server = built.app.listen(0, '127.0.0.1', () => resolve(server));
  });
  baseUrl = `http://127.0.0.1:${instance.address().port}`;
});

test.after(async () => {
  await cleanupTestData();
  await new Promise((resolve) => instance.close(resolve));
  await db.end();
});

test('mapMysqlErrorToHttp maps required MySQL errors to HTTP statuses', () => {
  assert.equal(mapMysqlErrorToHttp({ code: 'ER_DUP_ENTRY' }).status, 409);
  assert.equal(mapMysqlErrorToHttp({ code: 'ER_NO_REFERENCED_ROW' }).status, 400);
  assert.equal(mapMysqlErrorToHttp({ code: 'ER_NO_REFERENCED_ROW_2' }).status, 400);
  assert.equal(mapMysqlErrorToHttp({ code: 'ECONNREFUSED' }).status, 503);
  assert.equal(mapMysqlErrorToHttp({ code: 'ER_PARSE_ERROR' }).status, 500);
  assert.equal(mapMysqlErrorToHttp(new ValidationError('bad')).status, 400);
  assert.equal(mapMysqlErrorToHttp(new NotFoundError('missing')).status, 404);
});

test('validateGroupInput accepts three-digit groups and rejects invalid format', () => {
  assert.deepEqual(validateGroupInput({ name: ' 483 ' }), { name: '483' });
  assert.throws(() => validateGroupInput({ name: '48' }), ValidationError);
  assert.throws(() => validateGroupInput({ name: 'ABCD' }), ValidationError);
  assert.throws(() => validateGroupInput(null), ValidationError);
});

test('CacheService stores values, expires by TTL, invalidates and reports stats', () => {
  let now = 1000;
  const local = new CacheService({ ttlMs: 60000, now: () => now });
  assert.equal(local.get('missing'), undefined);
  local.set('a', { value: 1 });
  assert.deepEqual(local.get('a'), { value: 1 });
  let stats = local.stats();
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 1);
  assert.equal(stats.size, 1);
  assert.equal(stats.ttlSeconds, 60);
  assert.equal(stats.hitRate, 0.5);
  now += 60001;
  assert.equal(local.get('a'), undefined);
  stats = local.stats();
  assert.equal(stats.size, 0);
  local.set('b', 2);
  local.set('c', 3);
  local.invalidateAll();
  assert.equal(local.stats().size, 0);
});

test('migration files have up/down parts and migrations table tracks both', async () => {
  const dir = path.join(__dirname, '..', 'task5', 'migrations');
  const content = fs.readFileSync(path.join(dir, '001_create_students.sql'), 'utf8');
  const parsed = parseMigrationFile(content);
  assert.ok(parsed.up.some((sql) => /CREATE TABLE IF NOT EXISTS students/.test(sql)));
  assert.ok(parsed.down.some((sql) => /DROP TABLE IF EXISTS students/.test(sql)));
  const statements = parseStatements('-- comment\nSELECT 1;\nSELECT 2;');
  assert.equal(statements.length, 2);

  const applied = await getAppliedMigrations(pool);
  const names = applied.map((row) => row.name);
  assert.ok(names.includes('001_create_students.sql'));
  assert.ok(names.includes('002_create_groups.sql'));
  const status = await getMigrationStatus(pool);
  assert.deepEqual(status.pending, []);
});

test('GET /health returns service status', async () => {
  const response = await api('/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.group, '478');
});

test('GET /api/students supports pagination and caches repeated GET', async () => {
  const url = '/api/students?limit=3&offset=0&sortBy=name&sortOrder=asc';
  const first = await api(url);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-cache'), 'MISS');
  assert.equal(first.body.data.length, 3);
  assert.equal(first.body.pagination.limit, 3);
  assert.equal(first.body.pagination.offset, 0);
  assert.ok(first.body.pagination.total >= 100);
  assert.equal(
    first.body.pagination.pages,
    Math.ceil(first.body.pagination.total / 3)
  );
  assert.ok(first.body.data.every((row) => typeof row.group_name === 'string'));

  const second = await api(url);
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('x-cache'), 'HIT');
  assert.deepEqual(second.body, first.body);

  const cacheStats = await api('/api/cache/stats');
  assert.equal(cacheStats.status, 200);
  assert.ok(cacheStats.body.hits >= 1);

  const invalid = await api('/api/students?limit=0');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
});

test('GET /api/students/stats returns totals and group/course distributions', async () => {
  const response = await api('/api/students/stats');
  assert.equal(response.status, 200);
  assert.ok(response.body.total >= 100);
  assert.equal(typeof response.body.averageGrade, 'number');
  assert.equal(typeof response.body.minGrade, 'number');
  assert.equal(typeof response.body.maxGrade, 'number');
  assert.ok(response.body.byGroup['478'] >= 40);
  assert.ok(response.body.byGroup['479'] >= 35);
  assert.ok(response.body.byGroup['480'] >= 25);
  for (const course of ['1', '2', '3', '4']) {
    assert.ok(response.body.byCourse[course] >= 15);
  }
});

test('GET /api/students/:id returns 404 or 400 for bad ids', async () => {
  const missing = await api('/api/students/999999');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'STUDENT_NOT_FOUND');

  const invalid = await api('/api/students/abc');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
});

test('groups API lists groups, returns group students and creates group with conflict', async () => {
  const list = await api('/api/groups');
  assert.equal(list.status, 200);
  const names = list.body.data.map((group) => group.name);
  for (const expected of ['478', '479', '480', '481', '482']) {
    assert.ok(names.includes(expected));
  }
  const group478 = list.body.data.find((group) => group.name === '478');
  assert.ok(group478.id > 0);
  assert.equal(group478.student_count, Number(group478.student_count));

  const students = await api(`/api/groups/${group478.id}/students?limit=2`);
  assert.equal(students.status, 200);
  assert.equal(students.body.group.name, '478');
  assert.equal(students.body.data.length, 2);
  assert.ok(students.body.data.every((row) => row.group_name === '478'));
  assert.ok(students.body.pagination.total >= 40);

  const created = await api('/api/groups', { method: 'POST', body: { name: '483' } });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.name, '483');

  const duplicate = await api('/api/groups', { method: 'POST', body: { name: '483' } });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.mysqlCode, 'ER_DUP_ENTRY');

  const missing = await api('/api/groups/999999/students');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'GROUP_NOT_FOUND');
});

test('students CRUD validates input, invalidates cache and works end-to-end', async () => {
  const url = '/api/students?limit=3&offset=0&group_name=482';
  const before = await api(url);
  assert.equal(before.status, 200);
  assert.equal(before.headers.get('x-cache'), 'MISS');
  assert.equal(before.body.pagination.total, 0);

  const invalidName = await api('/api/students', {
    method: 'POST',
    body: { name: 'И', group_name: '482', course: 2, grade: 4.5 },
  });
  assert.equal(invalidName.status, 400);
  assert.equal(invalidName.body.error.code, 'VALIDATION_ERROR');

  const unknownGroup = await api('/api/students', {
    method: 'POST',
    body: { name: 'Тест API Группа', group_name: '489', course: 2, grade: 4.5 },
  });
  assert.equal(unknownGroup.status, 400);
  assert.equal(unknownGroup.body.error.code, 'GROUP_NOT_FOUND');

  const created = await api('/api/students', {
    method: 'POST',
    body: { name: 'Тест API Создание', group_name: '482', course: 2, grade: 4.5 },
  });
  assert.equal(created.status, 201);
  const id = created.body.data.id;
  assert.ok(id > 0);
  assert.equal(created.body.data.grade, 4.5);

  const afterCreate = await api(url);
  assert.equal(afterCreate.status, 200);
  assert.equal(afterCreate.headers.get('x-cache'), 'MISS');
  assert.ok(afterCreate.body.data.some((row) => row.id === id));

  const fetched = await api(`/api/students/${id}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.data.name, 'Тест API Создание');

  const updated = await api(`/api/students/${id}`, {
    method: 'PUT',
    body: { grade: 4.8 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.grade, 4.8);

  const deleted = await api(`/api/students/${id}`, { method: 'DELETE' });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.deleted, true);
  assert.equal(deleted.body.id, id);

  const afterDelete = await api(`/api/students/${id}`);
  assert.equal(afterDelete.status, 404);
});

test('POST /api/students/batch commits all inserts in a transaction', async () => {
  const body = [
    { name: 'Тест Откат 1', group_name: '482', course: 2, grade: 4.2 },
    { name: 'Тест Откат 2', group_name: '482', course: 2, grade: 4.3 },
  ];
  const response = await api('/api/students/batch', { method: 'POST', body });
  assert.equal(response.status, 201);
  assert.deepEqual(response.body, { created: 2, transaction: 'committed' });
  const [rows] = await pool.query(
    "SELECT name FROM students WHERE group_name = '482' AND name LIKE 'Тест Откат _' ORDER BY name"
  );
  assert.deepEqual(rows.map((row) => row.name), ['Тест Откат 1', 'Тест Откат 2']);
});

test('POST /api/students/batch rolls back all inserts when one insert fails', async () => {
  const existing = await api('/api/students', {
    method: 'POST',
    body: { name: 'Тест Откат Существующий', group_name: '482', course: 2, grade: 4.1 },
  });
  assert.equal(existing.status, 201);

  const response = await api('/api/students/batch', {
    method: 'POST',
    body: [
      { name: 'Тест Откат 3', group_name: '482', course: 2, grade: 4.4 },
      { name: 'Тест Откат Существующий', group_name: '482', course: 2, grade: 4.1 },
    ],
  });
  assert.equal(response.status, 409);
  assert.equal(response.body.transaction, 'rolled_back');
  assert.equal(response.body.error.mysqlCode, 'ER_DUP_ENTRY');

  const [newRows] = await pool.query(
    "SELECT id FROM students WHERE name = 'Тест Откат 3'"
  );
  assert.equal(newRows.length, 0);
  const [existingRows] = await pool.query(
    "SELECT id FROM students WHERE name = 'Тест Откат Существующий'"
  );
  assert.equal(existingRows.length, 1);

  const emptyBatch = await api('/api/students/batch', { method: 'POST', body: [] });
  assert.equal(emptyBatch.status, 400);
  assert.equal(emptyBatch.body.error.code, 'VALIDATION_ERROR');
});

test('metrics, cache stats and SQL logs capture queries and errors', async () => {
  const metricsResponse = await api('/api/metrics');
  assert.equal(metricsResponse.status, 200);
  assert.ok(metricsResponse.body.queries > 0);
  assert.ok(metricsResponse.body.avgTime >= 0);
  assert.ok(metricsResponse.body.errors >= 1);
  assert.ok(metricsResponse.body.cacheHitRate >= 0);
  assert.ok(metricsResponse.body.cacheHitRate <= 1);

  const cacheStats = await api('/api/cache/stats');
  assert.equal(cacheStats.status, 200);
  assert.ok(cacheStats.body.hits >= 1);
  assert.ok(cacheStats.body.misses >= 1);
  assert.equal(cacheStats.body.ttlSeconds, 60);

  const text = logs.join('\n');
  assert.match(text, /\[478\] SELECT /);
  assert.match(text, /\[478\] INSERT INTO students/);
  assert.match(text, /\[478\] BEGIN TRANSACTION/);
  assert.match(text, /\[478\] COMMIT/);
  assert.match(text, /\[478\] ROLLBACK/);
  assert.match(text, /BEGIN TRANSACTION/);
  assert.match(text, /ERROR ER_DUP_ENTRY/);
});

test('SQL injection payload is stored as plain data and table remains intact', async () => {
  const payload = "Тест Инъекция '; DROP TABLE students; --";
  const response = await api('/api/students', {
    method: 'POST',
    body: { name: payload, group_name: '482', course: 2, grade: 4.5 },
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.data.name, payload);

  const [tables] = await pool.query("SHOW TABLES LIKE 'students'");
  assert.equal(tables.length, 1);
  const fetched = await api(`/api/students/${response.body.data.id}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.data.name, payload);
});

test('oversized request body is rejected with 413 and unknown route with 404 JSON', async () => {
  const huge = JSON.stringify({
    name: 'x'.repeat(110 * 1024),
    group_name: '482',
    course: 2,
    grade: 4.5,
  });
  const response = await api('/api/students', { method: 'POST', body: huge });
  assert.equal(response.status, 413);
  assert.equal(response.body.error.code, 'PAYLOAD_TOO_LARGE');

  const missing = await api('/api/unknown-route');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');
});
