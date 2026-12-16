'use strict';

const fs = require('fs');
const path = require('path');
const { createPool } = require('../config/database');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');
const MIGRATION_PATTERN = /^\d{3}_.*\.sql$/;

function parseStatements(section) {
  return section
    .split(';')
    .map((chunk) =>
      chunk
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim()
    )
    .filter(Boolean);
}

function parseMigrationFile(content) {
  const match = content.match(/^\s*--\s*DOWN\s*$/m);
  if (!match) {
    return { up: parseStatements(content), down: [] };
  }
  const upPart = content.slice(0, match.index);
  const downPart = content.slice(match.index + match[0].length);
  return { up: parseStatements(upPart), down: parseStatements(downPart) };
}

function loadMigrationFiles(dir = MIGRATIONS_DIR) {
  return fs
    .readdirSync(dir)
    .filter((name) => MIGRATION_PATTERN.test(name))
    .sort()
    .map((name) => ({
      name,
      content: fs.readFileSync(path.join(dir, name), 'utf8'),
    }));
}

async function ensureMigrationsTable(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INT NOT NULL AUTO_INCREMENT,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_migrations_name (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function getAppliedMigrations(pool) {
  await ensureMigrationsTable(pool);
  const [rows] = await pool.query('SELECT name, applied_at FROM migrations ORDER BY name');
  return rows;
}

async function getMigrationStatus(pool, dir = MIGRATIONS_DIR) {
  const files = loadMigrationFiles(dir).map((file) => file.name);
  const appliedRows = await getAppliedMigrations(pool);
  const appliedNames = appliedRows.map((row) => row.name);
  const appliedSet = new Set(appliedNames);
  return {
    applied: appliedRows,
    pending: files.filter((name) => !appliedSet.has(name)),
  };
}

async function applyUp(pool, files, appliedNames, log, dir) {
  const applied = [];
  let statements = 0;
  for (const file of files) {
    if (appliedNames.has(file.name)) continue;
    const parsed = parseMigrationFile(file.content);
    for (const statement of parsed.up) {
      await pool.query(statement);
      statements += 1;
    }
    await pool.query('INSERT INTO migrations (name) VALUES (?)', [file.name]);
    appliedNames.add(file.name);
    applied.push(file.name);
    log(`[MIGRATE] Применена: ${file.name}`);
  }
  const total = appliedNames.size;
  if (applied.length === 0) log('[MIGRATE] Новых миграций нет');
  else log(`[MIGRATE] Применено миграций: ${applied.length}, всего: ${total}`);
  return { direction: 'up', applied, total, statements, dir };
}

async function rollbackOne(pool, files, appliedNames, log) {
  const ordered = [...appliedNames].sort().reverse();
  if (ordered.length === 0) {
    log('[MIGRATE] Нет применённых миграций для отката');
    return null;
  }
  const lastName = ordered[0];
  const file = files.find((item) => item.name === lastName);
  if (!file) {
    throw new Error(`Файл миграции не найден: ${lastName}`);
  }
  const parsed = parseMigrationFile(file.content);
  for (const statement of parsed.down) {
    await pool.query(statement);
  }
  await pool.query('DELETE FROM migrations WHERE name = ?', [lastName]);
  appliedNames.delete(lastName);
  log(`[MIGRATE] Откат: ${file.name}`);
  return lastName;
}

async function runMigrations(pool, options = {}) {
  const {
    direction = 'up',
    log = console.log,
    dir = MIGRATIONS_DIR,
    all = false,
  } = options;
  await ensureMigrationsTable(pool);
  const files = loadMigrationFiles(dir);
  const appliedRows = await getAppliedMigrations(pool);
  const appliedNames = new Set(appliedRows.map((row) => row.name));

  if (direction === 'up') {
    return applyUp(pool, files, appliedNames, log, dir);
  }

  if (direction === 'down') {
    const rolledBack = [];
    do {
      const name = await rollbackOne(pool, files, appliedNames, log);
      if (!name) break;
      rolledBack.push(name);
    } while (all);
    if (rolledBack.length > 0) {
      log(`[MIGRATE] Откат применён: ${rolledBack.length}, осталось: ${appliedNames.size}`);
    }
    return { direction: 'down', rolledBack, total: appliedNames.size };
  }

  throw new Error(`Неизвестное направление миграций: ${direction}`);
}

async function printStatus(pool, log = console.log) {
  const status = await getMigrationStatus(pool);
  log('=== Статус миграций ===');
  if (status.applied.length === 0) {
    log('Применённых миграций нет');
  } else {
    log('Применённые миграции:');
    for (const row of status.applied) {
      log(`  ✔ ${row.name}`);
    }
  }
  if (status.pending.length === 0) {
    log('Ожидают применения: нет');
  } else {
    log('Ожидают применения:');
    for (const name of status.pending) log(`  - ${name}`);
  }
  return status;
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'up';
  const pool = createPool();
  try {
    if (command === 'up') {
      await runMigrations(pool, { direction: 'up' });
    } else if (command === 'down' || command === 'rollback') {
      await runMigrations(pool, { direction: 'down', all: args.includes('--all') });
    } else if (command === 'status') {
      await printStatus(pool);
    } else {
      throw new Error(`Неизвестная команда: ${command}`);
    }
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
  MIGRATIONS_DIR,
  parseStatements,
  parseMigrationFile,
  loadMigrationFiles,
  ensureMigrationsTable,
  getAppliedMigrations,
  getMigrationStatus,
  runMigrations,
  printStatus,
  main,
};
