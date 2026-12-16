'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPool } = require('../lib/database');
const { ValidationError } = require('../lib/errors');
const { buildSeedStudents } = require('../lib/seed-students');
const { StudentDAO } = require('../task4/student-dao');
const {
  resetTable,
  seedStudents,
  createDemo,
  paginationDemo,
  filtersDemo,
  searchDemo,
  statsDemo,
} = require('../task4/mysql-dao');
const { captureLog } = require('./helpers');

let pool;
let dao;

async function resetSeed() {
  await resetTable(pool);
  await seedStudents(pool, { reset: false });
}

test.before(async () => {
  pool = createPool();
  dao = new StudentDAO({ pool });
});

test.beforeEach(async () => {
  await resetSeed();
});

test.after(async () => {
  await seedStudents(pool);
  await pool.end();
});

test('seed generator produces 100 unique students with required distributions', () => {
  const students = buildSeedStudents();
  assert.equal(students.length, 100);
  assert.equal(new Set(students.map((row) => row.name)).size, 100);
  const groupCounts = {};
  const courseCounts = {};
  for (const student of students) {
    groupCounts[student.group_name] = (groupCounts[student.group_name] || 0) + 1;
    courseCounts[student.course] = (courseCounts[student.course] || 0) + 1;
  }
  assert.deepEqual(groupCounts, { 478: 40, 479: 35, 480: 25 });
  assert.deepEqual(courseCounts, { 1: 30, 2: 35, 3: 20, 4: 15 });
  assert.equal(students.filter((row) => row.name.includes('Иван')).length, 3);
});

test('validation rejects invalid fields and allows NULL grade', async () => {
  await assert.rejects(
    dao.create({ name: 'И', group_name: '478', course: 2, grade: 4.5 }),
    (error) => error instanceof ValidationError && /слишком короткое/.test(error.message)
  );
  await assert.rejects(
    dao.create({ name: 'Иван', group_name: '47', course: 2, grade: 4.5 }),
    (error) => error instanceof ValidationError && /3 цифр/.test(error.message)
  );
  await assert.rejects(
    dao.create({ name: 'Иван', group_name: '478', course: 5, grade: 4.5 }),
    (error) => error instanceof ValidationError && /от 1 до 4/.test(error.message)
  );
  await assert.rejects(
    dao.create({ name: 'Иван', group_name: '478', course: 2, grade: 6 }),
    (error) => error instanceof ValidationError && /от 0 до 5/.test(error.message)
  );
  const created = await dao.create({ name: 'Без оценки', group_name: '479', course: 1, grade: null });
  assert.equal(created.grade, null);
  assert.match(created.name, /Без оценки/);
});

test('createDemo shows successful creation and validation errors', async () => {
  const { lines, log } = captureLog();
  const result = await createDemo(pool, log);
  assert.equal(result.created.id, 1);
  assert.equal(result.created.name, 'Иван');
  assert.equal(result.withoutGrade.grade, null);
  const text = lines.join('\n');
  assert.match(text, /✔ Создан: id=1, name=Иван/);
  assert.match(text, /✖ Ошибка: name слишком короткое/);
  assert.match(text, /✖ Ошибка: group_name должен состоять из 3 цифр/);
});

test('findAll returns pagination metadata and rows', async () => {
  const first = await dao.findAll({ limit: 5, offset: 0 });
  assert.equal(first.pagination.total, 100);
  assert.equal(first.pagination.limit, 5);
  assert.equal(first.pagination.offset, 0);
  assert.equal(first.pagination.page, 1);
  assert.equal(first.pagination.pages, 20);
  assert.equal(first.data.length, 5);
  assert.equal(first.data[0].name, 'Иван Иванов');

  const second = await dao.findAll({ limit: 5, offset: 5 });
  assert.equal(second.pagination.page, 2);
  assert.equal(second.data.length, 5);
  assert.equal(second.data[0].id, 6);

  const { lines, log } = captureLog();
  const demoResult = await paginationDemo(pool, log);
  assert.equal(demoResult.first.pagination.pages, 20);
  assert.match(lines.join('\n'), /Всего: 100, Страница: 1\/20/);
});

test('findAll supports combined filters', async () => {
  const seed = buildSeedStudents();
  const expectedGroupCourse = seed.filter(
    (row) => row.group_name === '478' && row.course === 2
  ).length;
  const byGroupCourse = await dao.findAll({ group_name: '478', course: 2, limit: 100 });
  assert.equal(byGroupCourse.pagination.total, expectedGroupCourse);
  assert.ok(byGroupCourse.data.every((row) => row.group_name === '478' && row.course === 2));

  const expectedRange = seed.filter(
    (row) => row.grade !== null && row.grade >= 4.0 && row.grade <= 5.0
  ).length;
  const byRange = await dao.findAll({ grade_min: 4.0, grade_max: 5.0, limit: 100 });
  assert.equal(byRange.pagination.total, expectedRange);
  assert.ok(byRange.data.every((row) => row.grade >= 4.0 && row.grade <= 5.0));

  const expectedCombined = seed.filter(
    (row) => row.group_name === '478' && row.course === 2 && row.grade >= 4.0
  ).length;
  const combined = await dao.findAll({
    group_name: '478',
    course: 2,
    grade_min: 4.0,
    limit: 100,
  });
  assert.equal(combined.pagination.total, expectedCombined);

  const { lines, log } = captureLog();
  await filtersDemo(pool, log);
  assert.match(lines.join('\n'), /Комбинированный фильтр/);
});

test('findAll sorts by name, grade and created_at', async () => {
  const byName = await dao.findAll({
    group_name: '478',
    sortBy: 'name',
    sortOrder: 'desc',
    limit: 3,
  });
  const names = byName.data.map((row) => row.name);
  assert.deepEqual(names, [...names].sort((a, b) => b.localeCompare(a, 'ru')));

  const byGrade = await dao.findAll({
    group_name: '478',
    sortBy: 'grade',
    sortOrder: 'desc',
    limit: 3,
  });
  assert.equal(byGrade.data[0].grade, 5.0);
  assert.ok(byGrade.data[0].grade >= byGrade.data[1].grade);
  assert.ok(byGrade.data[1].grade >= byGrade.data[2].grade);

  const byDate = await dao.findAll({
    sortBy: 'created_at',
    sortOrder: 'asc',
    limit: 3,
  });
  assert.equal(byDate.data.length, 3);
});

test('search finds three students and blocks SQL injection', async () => {
  const rows = await dao.search('Иван');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.name), [
    'Иван Иванов',
    'Иван Петров',
    'Иван Сидоров',
  ]);
  assert.equal((await dao.search("' OR '1'='1")).length, 0);
  await assert.rejects(() => dao.search('   '), ValidationError);

  const { lines, log } = captureLog();
  await searchDemo(pool, log);
  assert.match(lines.join('\n'), /Найдено: 3 студента/);
});

test('findById, update and delete work with affected/changed rows', async () => {
  const found = await dao.findById(1);
  assert.equal(found.name, 'Иван Иванов');
  assert.equal(await dao.findById(999999), null);

  const updated = await dao.update(1, { grade: 4.9 });
  assert.equal(updated.affectedRows, 1);
  assert.equal(updated.changedRows, 1);
  assert.equal(updated.data.grade, 4.9);

  const same = await dao.update(1, { grade: 4.9 });
  assert.equal(same.affectedRows, 1);
  assert.equal(same.changedRows, 0);

  const cleared = await dao.update(1, { grade: null });
  assert.equal(cleared.data.grade, null);

  const missing = await dao.update(999999, { grade: 4.0 });
  assert.equal(missing.affectedRows, 0);
  assert.equal(missing.data, null);

  const deleted = await dao.delete(1);
  assert.equal(deleted.affectedRows, 1);
  assert.equal(deleted.deleted, true);
  assert.equal(await dao.findById(1), null);
  const again = await dao.delete(1);
  assert.equal(again.affectedRows, 0);
  assert.equal(again.deleted, false);
});

test('getStats returns totals, averages and distributions', async () => {
  const stats = await dao.getStats();
  assert.equal(stats.total, 100);
  assert.equal(typeof stats.averageGrade, 'number');
  assert.ok(stats.averageGrade > 0 && stats.averageGrade <= 5);
  assert.equal(stats.minGrade, 2.5);
  assert.equal(stats.maxGrade, 5);
  assert.deepEqual(stats.byGroup, { 478: 40, 479: 35, 480: 25 });
  assert.deepEqual(stats.byCourse, { 1: 30, 2: 35, 3: 20, 4: 15 });

  const { lines, log } = captureLog();
  await statsDemo(pool, log);
  const text = lines.join('\n');
  assert.match(text, /Всего студентов: \t100/);
  assert.match(text, /479: 35/);
  assert.match(text, /4 курс: 15/);
});

test('DAO rejects invalid options and identifiers', async () => {
  await assert.rejects(() => dao.findAll({ limit: 0 }), ValidationError);
  await assert.rejects(() => dao.findAll({ limit: 101 }), ValidationError);
  await assert.rejects(() => dao.findAll({ sortBy: 'password' }), ValidationError);
  await assert.rejects(() => dao.findAll({ grade_min: 5, grade_max: 2 }), ValidationError);
  await assert.rejects(() => dao.findById('abc'), ValidationError);
  await assert.rejects(() => dao.update(1, {}), ValidationError);
});
