'use strict';

const { createPool } = require('../lib/database');
const { buildSeedStudents } = require('../lib/seed-students');
const { GROUP, formatGrade } = require('../lib/common');
const { createTable } = require('../task2/mysql-crud');
const { StudentDAO } = require('./student-dao');

const SEED_BATCH = 50;

async function resetTable(pool) {
  await createTable(pool, { drop: true });
}

async function seedStudents(pool, options = {}) {
  const { reset = true, count = 100 } = options;
  if (reset) await resetTable(pool);
  const students = buildSeedStudents(count);
  for (let start = 0; start < students.length; start += SEED_BATCH) {
    const batch = students.slice(start, start + SEED_BATCH);
    const placeholders = batch.map(() => '(?, ?, ?, ?)').join(', ');
    const params = batch.flatMap((student) => [
      student.name,
      student.group_name,
      student.course,
      student.grade,
    ]);
    await pool.query(
      `INSERT INTO students (name, group_name, course, grade) VALUES ${placeholders}`,
      params
    );
  }
  return students.length;
}

async function structureDemo(log = console.log) {
  log('=== StudentDAO: структура класса ===');
  log('class StudentDAO {');
  log('  constructor({ pool })        — использует пул соединений');
  log('  async create(data)           — создание студента с валидацией');
  log('  async findById(id)           — получение по ID');
  log('  async findAll(options)       — пагинация, фильтры, сортировка');
  log('  async update(id, data)       — обновление полей');
  log('  async delete(id)             — удаление по ID');
  log('  async search(query)          — поиск по имени');
  log('  async getStats()             — статистика по группе и курсам');
  log('}');
  log('Валидация: name 2..100, group_name — 3 цифры, course 1..4, grade 0..5 или NULL');
  log('SQL инкапсулирован: снаружи только методы DAO и параметризованные запросы');
  return { methods: ['create', 'findById', 'findAll', 'update', 'delete', 'search', 'getStats'] };
}

async function createDemo(pool, log = console.log) {
  log(`=== StudentDAO (группа ${GROUP}) ===`);
  log('--- Создание с валидацией ---');
  await resetTable(pool);
  const dao = new StudentDAO({ pool });
  const created = await dao.create({ name: 'Иван', group_name: GROUP, course: 2, grade: 4.5 });
  log(`✔ Создан: id=${created.id}, name=${created.name}, group=${created.group_name}`);

  const invalidSamples = [
    { name: 'И', group_name: GROUP, course: 2, grade: 4.5 },
    { name: 'Мария', group_name: '47', course: 2, grade: 4.5 },
    { name: 'Пётр', group_name: GROUP, course: 5, grade: 4.5 },
    { name: 'Ольга', group_name: GROUP, course: 2, grade: 6 },
  ];
  for (const sample of invalidSamples) {
    try {
      await dao.create(sample);
    } catch (error) {
      log(`✖ Ошибка: ${error.message}`);
    }
  }
  const withoutGrade = await dao.create({ name: 'Без оценки', group_name: GROUP, course: 1, grade: null });
  log(`✔ Создан с grade=NULL: id=${withoutGrade.id}, name=${withoutGrade.name}`);
  return { created, withoutGrade };
}

async function paginationDemo(pool, log = console.log) {
  log(`=== StudentDAO (группа ${GROUP}) ===`);
  log('--- Пагинация ---');
  await seedStudents(pool);
  const dao = new StudentDAO({ pool });
  const result = await dao.findAll({ limit: 5, offset: 0 });
  log(`findAll({ limit: 5, offset: 0 }):`);
  log(`Всего: ${result.pagination.total}, Страница: ${result.pagination.page}/${result.pagination.pages}`);
  for (const row of result.data) {
    log(`id=${row.id}, name=${row.name}, group=${row.group_name}, grade=${formatGrade(row.grade)}`);
  }
  const second = await dao.findAll({ limit: 5, offset: 5 });
  log(`Следующая страница: ${second.pagination.page}/${second.pagination.pages} (offset=5), первый id=${second.data[0].id}`);
  return { first: result, second };
}

async function filtersDemo(pool, log = console.log) {
  log(`=== StudentDAO (группа ${GROUP}) ===`);
  log('--- Фильтры и сортировка ---');
  await seedStudents(pool);
  const dao = new StudentDAO({ pool });

  const byGroupCourse = await dao.findAll({ group_name: GROUP, course: 2, limit: 100 });
  log(`findAll({ group_name: '${GROUP}', course: 2 }):`);
  log(`Найдено: ${byGroupCourse.pagination.total} студентов`);

  const secondGroup = await dao.findAll({ group_name: '479', limit: 100 });
  log(`findAll({ group_name: '479' }):`);
  log(`Найдено: ${secondGroup.pagination.total} студентов`);

  const byGrade = await dao.findAll({ grade_min: 4.0, grade_max: 5.0, limit: 100 });
  log(`findAll({ grade_min: 4.0, grade_max: 5.0 }):`);
  log(`Найдено: ${byGrade.pagination.total} студентов`);

  const combined = await dao.findAll({
    group_name: GROUP,
    course: 2,
    grade_min: 4.0,
    limit: 100,
  });
  log(`Комбинированный фильтр (${GROUP}, курс 2, grade >= 4.0):`);
  log(`Найдено: ${combined.pagination.total} студентов`);

  const sorted = await dao.findAll({
    group_name: GROUP,
    sortBy: 'grade',
    sortOrder: 'desc',
    limit: 3,
  });
  log(`Сортировка по grade DESC (${GROUP}, первые 3):`);
  for (const row of sorted.data) {
    log(`id=${row.id}, name=${row.name}, grade=${formatGrade(row.grade)}`);
  }
  return { byGroupCourse, secondGroup, byGrade, combined, sorted };
}

async function searchDemo(pool, log = console.log) {
  log(`=== StudentDAO (группа ${GROUP}) ===`);
  log('--- Поиск ---');
  await seedStudents(pool);
  const dao = new StudentDAO({ pool });
  const rows = await dao.search('Иван');
  log(`search('Иван'):`);
  log(`Найдено: ${rows.length} студента`);
  for (const row of rows) {
    log(`id=${row.id}, name=${row.name}, group=${row.group_name}`);
  }
  return rows;
}

async function statsDemo(pool, log = console.log) {
  log(`=== StudentDAO (группа ${GROUP}) ===`);
  log('--- Статистика ---');
  await seedStudents(pool);
  const dao = new StudentDAO({ pool });
  const stats = await dao.getStats();
  log(`Всего студентов: \t${stats.total}`);
  log(`Средний балл: \t${stats.averageGrade === null ? 'NULL' : formatGrade(stats.averageGrade)}`);
  log(`Минимальная оценка: \t${formatGrade(stats.minGrade)}`);
  log(`Максимальная оценка: \t${formatGrade(stats.maxGrade)}`);
  log('По группам:');
  for (const [name, count] of Object.entries(stats.byGroup)) {
    log(`${name}: ${count}`);
  }
  log('По курсам:');
  for (const [course, count] of Object.entries(stats.byCourse)) {
    log(`${course} курс: ${count}`);
  }
  return stats;
}

function parseSection(argv) {
  const raw = argv.find((arg) => arg.startsWith('--section='));
  if (raw) return raw.split('=')[1];
  const index = argv.indexOf('--section');
  if (index >= 0 && argv[index + 1]) return argv[index + 1];
  return 'all';
}

async function runSection(section, pool, log = console.log) {
  switch (section) {
    case 'structure':
      return structureDemo(log);
    case 'create':
      return createDemo(pool, log);
    case 'pagination':
      return paginationDemo(pool, log);
    case 'filters':
      return filtersDemo(pool, log);
    case 'search':
      return searchDemo(pool, log);
    case 'stats':
      return statsDemo(pool, log);
    case 'all': {
      const results = {};
      results.structure = await structureDemo(log);
      results.create = await createDemo(pool, log);
      results.pagination = await paginationDemo(pool, log);
      results.filters = await filtersDemo(pool, log);
      results.search = await searchDemo(pool, log);
      results.stats = await statsDemo(pool, log);
      return results;
    }
    default:
      throw new Error(`Неизвестная секция: ${section}`);
  }
}

async function main() {
  const section = parseSection(process.argv.slice(2));
  const pool = createPool();
  try {
    await runSection(section, pool);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  resetTable,
  seedStudents,
  structureDemo,
  createDemo,
  paginationDemo,
  filtersDemo,
  searchDemo,
  statsDemo,
  parseSection,
  runSection,
  main,
};
