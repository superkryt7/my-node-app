'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPool } = require('../lib/database');
const {
  createDemo,
  insertDemo,
  prepareEmpty,
  prepareSeed,
  selectDemo,
  updateDemo,
  deleteDemo,
  injectionDemo,
  parseSection,
} = require('../task2/mysql-crud');
const { captureLog } = require('./helpers');

let pool;

test.before(async () => {
  pool = createPool();
});

test.after(async () => {
  await pool.end();
});

test('createDemo creates students table with required columns and InnoDB/utf8mb4', async () => {
  const { lines, log } = captureLog();
  const result = await createDemo(pool, log);
  assert.deepEqual(result.columns, ['id', 'name', 'group_name', 'course', 'grade', 'created_at']);
  assert.match(lines.join('\n'), /Таблица students создана/);
  const [[table]] = await pool.query(
    `SELECT ENGINE, TABLE_COLLATION FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = 'students'`
  );
  assert.equal(table.ENGINE, 'InnoDB');
  assert.match(table.TABLE_COLLATION, /^utf8mb4/);
});

test('insertDemo returns insertId and affectedRows for single and multi insert', async () => {
  await prepareEmpty(pool);
  const { lines, log } = captureLog();
  const result = await insertDemo(pool, log);
  assert.equal(result.single.insertId, 1);
  assert.equal(result.single.affectedRows, 1);
  assert.equal(result.multi.affectedRows, 3);
  const text = lines.join('\n');
  assert.match(text, /id=1, affectedRows=1/);
  assert.match(text, /affectedRows=3/);
  const [[count]] = await pool.query('SELECT COUNT(*) AS total FROM students');
  assert.equal(Number(count.total), 4);
});

test('selectDemo returns all rows, group filter sorted by grade and pagination', async () => {
  await prepareSeed(pool);
  const { lines, log } = captureLog();
  const result = await selectDemo(pool, log);
  assert.equal(result.all.length, 4);
  assert.deepEqual(result.all.map((row) => row.id), [1, 2, 3, 4]);
  assert.deepEqual(result.byGroup.map((row) => row.name), ['Иван', 'Петр', 'Мария']);
  assert.deepEqual(result.byGroup.map((row) => row.grade), [4.5, 4.2, 3.8]);
  assert.deepEqual(result.page1.map((row) => row.id), [1, 2]);
  assert.deepEqual(result.page2.map((row) => row.id), [3, 4]);
  assert.match(lines.join('\n'), /Студенты группы 478/);
});

test('updateDemo shows affectedRows=1 with changedRows=1 then changedRows=0', async () => {
  await prepareSeed(pool);
  const { log } = captureLog();
  const result = await updateDemo(pool, log);
  assert.equal(result.first.affectedRows, 1);
  assert.equal(result.first.changedRows, 1);
  assert.equal(result.second.affectedRows, 1);
  assert.equal(result.second.changedRows, 0);
  const [[row]] = await pool.query('SELECT grade FROM students WHERE id = 1');
  assert.equal(row.grade, 4.8);
});

test('deleteDemo deletes one student and then all students of group 478', async () => {
  await prepareSeed(pool);
  const { lines, log } = captureLog();
  const result = await deleteDemo(pool, log);
  assert.equal(result.single.affectedRows, 1);
  assert.equal(result.group.affectedRows, 2);
  assert.equal(result.rest.length, 1);
  assert.equal(result.rest[0].group_name, '479');
  assert.match(lines.join('\n'), /Удалены студенты группы 478/);
});

test('injectionDemo shows unsafe concatenation and safe placeholders', async () => {
  await prepareSeed(pool);
  const { lines, log } = captureLog();
  const result = await injectionDemo(pool, log);
  assert.equal(result.unsafeCount, 4);
  assert.equal(result.safeCount, 0);
  assert.equal(result.destructiveSafeCount, 0);
  assert.equal(result.tableExists, true);
  const text = lines.join('\n');
  assert.match(text, /Конкатенация строк: найдено 4/);
  assert.match(text, /Параметризованный запрос безопасен/);
  const [tables] = await pool.query("SHOW TABLES LIKE 'students'");
  assert.equal(tables.length, 1);
});

test('parseSection supports --section value and defaults to all', () => {
  assert.equal(parseSection([]), 'all');
  assert.equal(parseSection(['--section=update']), 'update');
  assert.equal(parseSection(['--section', 'delete']), 'delete');
});
