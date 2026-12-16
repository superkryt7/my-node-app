'use strict';

const { createPool } = require('../config/database');
const { runMigrations } = require('./migrate');
const { buildSeedStudents } = require('../../lib/seed-students');

const SEED_BATCH = 50;

async function seedStudents(pool) {
  await pool.query('DELETE FROM students');
  const students = buildSeedStudents(100);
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

async function main() {
  const pool = createPool();
  try {
    await runMigrations(pool, { direction: 'up', log: () => {} });
    const count = await seedStudents(pool);
    console.log(`[SEED] Студентов добавлено: ${count} (группы 478, 479, 480)`);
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

module.exports = { seedStudents, main };
