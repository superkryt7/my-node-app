'use strict';

const { createPool } = require('../lib/database');
const { GROUP, OTHER_GROUP, formatGrade } = require('../lib/common');

const CREATE_TABLE_SQL = `
CREATE TABLE students (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  group_name VARCHAR(20) NOT NULL,
  course INT NOT NULL,
  grade DECIMAL(3,2) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_group_name (group_name, name),
  KEY idx_students_group (group_name),
  KEY idx_students_grade (grade)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
`;

const DEMO_STUDENTS = [
  { name: 'Иван', group_name: GROUP, course: 2, grade: 4.5 },
  { name: 'Мария', group_name: GROUP, course: 2, grade: 3.8 },
  { name: 'Петр', group_name: GROUP, course: 2, grade: 4.2 },
  { name: 'Ольга', group_name: OTHER_GROUP, course: 1, grade: 4.7 },
];

async function createTable(pool, { drop = true } = {}) {
  if (drop) await pool.query('DROP TABLE IF EXISTS students');
  await pool.query(CREATE_TABLE_SQL);
}

async function createDemo(pool, log = console.log) {
  log('=== Создание таблицы ===');
  await createTable(pool, { drop: true });
  const [columns] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'students'
     ORDER BY ORDINAL_POSITION`
  );
  log(`✔ Таблица students создана (InnoDB, utf8mb4)`);
  log(`Столбцы: ${columns.map((column) => column.COLUMN_NAME).join(', ')}`);
  return { created: true, columns: columns.map((column) => column.COLUMN_NAME) };
}

async function insertDemo(pool, log = console.log) {
  log('=== INSERT ===');
  const first = DEMO_STUDENTS[0];
  const [single] = await pool.query(
    'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
    [first.name, first.group_name, first.course, first.grade]
  );
  log(`✔ Вставлен студент: id=${single.insertId}, affectedRows=${single.affectedRows}`);

  const rest = DEMO_STUDENTS.slice(1);
  const placeholders = rest.map(() => '(?, ?, ?, ?)').join(', ');
  const params = rest.flatMap((student) => [
    student.name,
    student.group_name,
    student.course,
    student.grade,
  ]);
  const [multi] = await pool.query(
    `INSERT INTO students (name, group_name, course, grade) VALUES ${placeholders}`,
    params
  );
  log(`✔ Вставлено ${rest.length} студента: affectedRows=${multi.affectedRows}`);
  return { single, multi };
}

async function prepareEmpty(pool) {
  await createTable(pool, { drop: true });
}

async function prepareSeed(pool) {
  await createTable(pool, { drop: true });
  return insertDemo(pool, () => {});
}

async function selectDemo(pool, log = console.log) {
  log('=== SELECT ===');
  const [all] = await pool.query(
    'SELECT id, name, group_name, grade FROM students ORDER BY id'
  );
  log('Все студенты:');
  for (const row of all) {
    log(`id=${row.id}, name=${row.name}, group=${row.group_name}, grade=${formatGrade(row.grade)}`);
  }

  const [byGroup] = await pool.query(
    'SELECT id, name, grade FROM students WHERE group_name = ? ORDER BY grade DESC, id',
    [GROUP]
  );
  log(`Студенты группы ${GROUP} (сортировка по grade):`);
  for (const row of byGroup) {
    log(`id=${row.id}, name=${row.name}, grade=${formatGrade(row.grade)}`);
  }

  const [page1] = await pool.query(
    'SELECT id, name FROM students ORDER BY id LIMIT ? OFFSET ?',
    [2, 0]
  );
  const [page2] = await pool.query(
    'SELECT id, name FROM students ORDER BY id LIMIT ? OFFSET ?',
    [2, 2]
  );
  log('Пагинация (LIMIT 2):');
  log(`  offset=0: ${page1.map((row) => `${row.id}:${row.name}`).join(', ')}`);
  log(`  offset=2: ${page2.map((row) => `${row.id}:${row.name}`).join(', ')}`);
  return { all, byGroup, page1, page2 };
}

async function updateDemo(pool, log = console.log) {
  log('=== UPDATE ===');
  const [first] = await pool.query('UPDATE students SET grade = ? WHERE id = ?', [4.8, 1]);
  log(`✔ Обновлён студент id=1: affectedRows=${first.affectedRows}, changedRows=${first.changedRows}`);
  const [second] = await pool.query('UPDATE students SET grade = ? WHERE id = ?', [4.8, 1]);
  log(`✔ Повторное обновление: affectedRows=${second.affectedRows}, changedRows=${second.changedRows}`);
  return { first, second };
}

async function deleteDemo(pool, log = console.log) {
  log('=== DELETE ===');
  const [single] = await pool.query('DELETE FROM students WHERE id = ?', [1]);
  log(`✔ Удалён студент id=1: affectedRows=${single.affectedRows}`);
  const [group] = await pool.query('DELETE FROM students WHERE group_name = ?', [GROUP]);
  log(`✔ Удалены студенты группы ${GROUP}: affectedRows=${group.affectedRows}`);
  const [rest] = await pool.query('SELECT id, name, group_name FROM students ORDER BY id');
  log(`Осталось студентов: ${rest.length} (группа ${rest[0] ? rest[0].group_name : '—'})`);
  return { single, group, rest };
}

async function injectionDemo(pool, log = console.log) {
  log('=== Защита от SQL-инъекции ===');
  const injection = "' OR '1'='1";
  const unsafeSql = `SELECT id, name FROM students WHERE name = '${injection}'`;
  const [unsafeRows] = await pool.query(unsafeSql);
  log(`Попытка инъекции: ${injection}`);
  log(`✖ Конкатенация строк: найдено ${unsafeRows.length} записей (утечка всех данных)`);
  const [safeRows] = await pool.query('SELECT id, name FROM students WHERE name = ?', [injection]);
  log(`✔ Параметризованный запрос: найдено ${safeRows.length} записей`);

  const destructive = "'; DROP TABLE students; --";
  const [destructiveSafe] = await pool.query('SELECT id FROM students WHERE name = ?', [destructive]);
  const [tables] = await pool.query("SHOW TABLES LIKE 'students'");
  log(`Опасный ввод: ${destructive}`);
  log(`✔ Параметризованный запрос безопасен (найдено ${destructiveSafe.length}), таблица students существует: ${tables.length === 1 ? 'да' : 'нет'}`);
  log('✖ Конкатенация с multipleStatements выполнила бы DROP TABLE students');
  return {
    injection,
    unsafeCount: unsafeRows.length,
    safeCount: safeRows.length,
    destructiveSafeCount: destructiveSafe.length,
    tableExists: tables.length === 1,
  };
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
    case 'create':
      return createDemo(pool, log);
    case 'insert':
      await prepareEmpty(pool);
      return insertDemo(pool, log);
    case 'select':
      await prepareSeed(pool);
      return selectDemo(pool, log);
    case 'update':
      await prepareSeed(pool);
      return updateDemo(pool, log);
    case 'delete':
      await prepareSeed(pool);
      return deleteDemo(pool, log);
    case 'injection':
      await prepareSeed(pool);
      return injectionDemo(pool, log);
    case 'all': {
      const results = {};
      results.create = await createDemo(pool, log);
      results.insert = await insertDemo(pool, log);
      results.select = await selectDemo(pool, log);
      results.update = await updateDemo(pool, log);
      results.delete = await deleteDemo(pool, log);
      results.injection = await injectionDemo(pool, log);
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
  CREATE_TABLE_SQL,
  DEMO_STUDENTS,
  createTable,
  createDemo,
  insertDemo,
  prepareEmpty,
  prepareSeed,
  selectDemo,
  updateDemo,
  deleteDemo,
  injectionDemo,
  parseSection,
  runSection,
  main,
};
