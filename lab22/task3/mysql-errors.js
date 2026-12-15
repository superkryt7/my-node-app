'use strict';

const { spawn } = require('child_process');
const { createPool, createConnection } = require('../lib/database');
const { getDbConfig } = require('../lib/config');
const { describeConnectionError, classifyMysqlError } = require('../lib/errors');
const { GROUPS, round } = require('../lib/common');
const { PoolManager } = require('../lib/pool-manager');

const BIG_DATA_COUNT = 100000;
const BIG_DATA_BATCH = 1000;
const TX_TABLE = 'task3_transactions';

function getRawPool(pool) {
  return pool && pool.pool ? pool.pool : pool;
}

async function demoNetworkError(log = console.log) {
  const overrides = { port: 9999, connectTimeout: 2000 };
  const config = getDbConfig(overrides);
  log('=== Сетевые ошибки ===');
  let actualCode = null;
  try {
    const connection = await createConnection(overrides);
    await connection.end();
    log('Неожиданно: подключение к localhost:9999 установлено');
  } catch (error) {
    actualCode = error.code;
    log(describeConnectionError(error, config));
  }
  const simulated = [
    Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }),
    Object.assign(new Error('Connection lost'), { code: 'PROTOCOL_CONNECTION_LOST' }),
  ];
  for (const error of simulated) {
    const text = describeConnectionError(error, config);
    log(`${text} (категория: ${classifyMysqlError(error)})`);
  }
  return { actualCode, category: classifyMysqlError({ code: actualCode || 'ECONNREFUSED' }) };
}

async function demoAuthError(log = console.log) {
  const overrides = { password: 'wrong-password' };
  const config = getDbConfig(overrides);
  log('=== Ошибка аутентификации ===');
  try {
    const connection = await createConnection(overrides);
    await connection.end();
    log('Неожиданно: удалось войти с неверным паролем');
    return { code: null };
  } catch (error) {
    log(describeConnectionError(error, config));
    log(`Категория: ${classifyMysqlError(error)}`);
    return { code: error.code, category: classifyMysqlError(error) };
  }
}

async function demoSyntaxError(pool, log = console.log) {
  log('=== Ошибка синтаксиса ===');
  const sql = 'SELECT * FRM students';
  try {
    await pool.query(sql);
    return { code: null };
  } catch (error) {
    log(`[${error.code}] Синтаксическая ошибка: ${sql}`);
    log(`Категория: ${classifyMysqlError(error)}`);
    return { code: error.code, category: classifyMysqlError(error) };
  }
}

async function demoDuplicateError(pool, log = console.log) {
  log('=== Дублирование уникального ключа ===');
  await pool.query('DROP TABLE IF EXISTS task3_unique_demo');
  await pool.query(`
    CREATE TABLE task3_unique_demo (
      id INT NOT NULL PRIMARY KEY,
      label VARCHAR(50) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await pool.query('INSERT INTO task3_unique_demo (id, label) VALUES (?, ?)', [1, 'первая запись']);
  try {
    await pool.query('INSERT INTO task3_unique_demo (id, label) VALUES (?, ?)', [1, 'дубликат']);
    return { code: null };
  } catch (error) {
    log(`[${error.code}] Дублирование ключа: id=1`);
    log(`Категория: ${classifyMysqlError(error)}`);
    return { code: error.code, category: classifyMysqlError(error) };
  }
}

async function demoNullError(pool, log = console.log) {
  log('=== NULL в NOT NULL столбце ===');
  await pool.query('DROP TABLE IF EXISTS task3_not_null_demo');
  await pool.query(`
    CREATE TABLE task3_not_null_demo (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(50) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  try {
    await pool.query('INSERT INTO task3_not_null_demo (name) VALUES (?)', [null]);
    return { code: null };
  } catch (error) {
    log(`[${error.code}] NULL в NOT NULL столбце: name`);
    log(`Категория: ${classifyMysqlError(error)}`);
    return { code: error.code, category: classifyMysqlError(error) };
  }
}

async function demoForeignKeyError(pool, log = console.log) {
  log('=== Нарушение внешнего ключа ===');
  await pool.query('DROP TABLE IF EXISTS task3_students_demo');
  await pool.query('DROP TABLE IF EXISTS task3_groups_demo');
  await pool.query(`
    CREATE TABLE task3_groups_demo (
      id INT NOT NULL PRIMARY KEY,
      name VARCHAR(20) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await pool.query(`
    CREATE TABLE task3_students_demo (
      id INT NOT NULL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      group_id INT NOT NULL,
      CONSTRAINT fk_task3_group FOREIGN KEY (group_id)
        REFERENCES task3_groups_demo (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await pool.query('INSERT INTO task3_groups_demo (id, name) VALUES (?, ?)', [1, '478']);
  try {
    await pool.query(
      'INSERT INTO task3_students_demo (id, name, group_id) VALUES (?, ?, ?)',
      [1, 'Иван', 999]
    );
    return { code: null };
  } catch (error) {
    log(`[${error.code}] Нарушение внешнего ключа: группа 999 не найдена`);
    log(`Категория: ${classifyMysqlError(error)}`);
    return { code: error.code, category: classifyMysqlError(error) };
  }
}

async function demoPoolErrors(log = console.log) {
  log('=== Обработка ошибок пула ===');
  const manager = new PoolManager({}, { log });
  try {
    log(`Слушатель error установлен на пуле (поколение ${manager.generation})`);
    const simulated = Object.assign(new Error('Соединение с сервером потеряно'), {
      code: 'PROTOCOL_CONNECTION_LOST',
    });
    manager.rawPool.emit('error', simulated);
    await manager.waitForIdle();
    const [rows] = await manager.query('SELECT 1 AS ok');
    log(`✔ Новый пул работает: SELECT 1 = ${rows[0].ok}`);
    return { generation: manager.generation, ok: Number(rows[0].ok) };
  } finally {
    await manager.end();
  }
}

const BIG_DATA_DDL = `
CREATE TABLE big_data (
  id INT NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  group_name VARCHAR(20) NOT NULL,
  course INT NOT NULL,
  grade DECIMAL(3,2) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
`;

function buildBigDataRow(id) {
  return {
    id,
    name: `Студент ${String(id).padStart(6, '0')}`,
    group_name: GROUPS[(id - 1) % 3],
    course: ((id - 1) % 4) + 1,
    grade: round(2.5 + ((id * 47) % 251) / 100, 2),
  };
}

async function ensureBigData(pool, count = BIG_DATA_COUNT, log = () => {}, options = {}) {
  const { force = false } = options;
  const [tables] = await pool.query(
    "SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'big_data'"
  );
  const exists = Number(tables[0].total) > 0;
  if (exists && !force) {
    const [[row]] = await pool.query('SELECT COUNT(*) AS total FROM big_data');
    if (Number(row.total) === count) return { generated: 0, total: count };
  }
  await pool.query('DROP TABLE IF EXISTS big_data');
  await pool.query(BIG_DATA_DDL);
  log(`Генерация ${count} записей в big_data...`);
  for (let start = 1; start <= count; start += BIG_DATA_BATCH) {
    const end = Math.min(start + BIG_DATA_BATCH - 1, count);
    const flat = [];
    const placeholders = [];
    for (let id = start; id <= end; id += 1) {
      const row = buildBigDataRow(id);
      placeholders.push('(?, ?, ?, ?, ?)');
      flat.push(row.id, row.name, row.group_name, row.course, row.grade);
    }
    await pool.query(
      `INSERT INTO big_data (id, name, group_name, course, grade) VALUES ${placeholders.join(', ')}`,
      flat
    );
  }
  const [[totalRow]] = await pool.query('SELECT COUNT(*) AS total FROM big_data');
  return { generated: count, total: Number(totalRow.total) };
}

async function streamBigData(pool, options = {}) {
  const {
    log = console.log,
    expectedCount = BIG_DATA_COUNT,
    silent = false,
    milestones = [10000, 50000, 100000],
  } = options;
  const started = process.hrtime.bigint();
  const memoryStart = process.memoryUsage();
  let peakRss = memoryStart.rss;
  let peakHeap = memoryStart.heapUsed;
  let count = 0;
  const byGroup = {};

  const rawPool = getRawPool(pool);
  const stream = rawPool.query('SELECT id, name, group_name, course, grade FROM big_data').stream();
  await new Promise((resolve, reject) => {
    stream.on('data', (row) => {
      count += 1;
      byGroup[row.group_name] = (byGroup[row.group_name] || 0) + 1;
      const memory = process.memoryUsage();
      if (memory.rss > peakRss) peakRss = memory.rss;
      if (memory.heapUsed > peakHeap) peakHeap = memory.heapUsed;
      if (!silent && milestones.includes(count)) {
        const percent = Math.round((count / expectedCount) * 100);
        log(`[STREAM] Получено: ${count} (${percent}%)`);
      }
    });
    stream.on('end', resolve);
    stream.on('error', reject);
  });

  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const peakRssMb = round(peakRss / 1048576, 1);
  const peakHeapMb = round(peakHeap / 1048576, 1);
  const baselineRssMb = round(memoryStart.rss / 1048576, 1);
  const deltaRssMb = round((peakRss - memoryStart.rss) / 1048576, 1);
  const result = {
    count,
    elapsedMs,
    peakRssMb,
    peakHeapMb,
    baselineRssMb,
    deltaRssMb,
    byGroup,
  };
  if (!silent) {
    log(`✔ Обработано за ${(elapsedMs / 1000).toFixed(2)} сек`);
    log(`Пик памяти: ${peakRssMb} МБ (прирост RSS: ${deltaRssMb} МБ)`);
  }
  return result;
}

async function runStreamDemo(pool, log = console.log) {
  log('=== Потоковый запрос ===');
  const generated = await ensureBigData(pool, BIG_DATA_COUNT, log);
  log(`Таблица big_data готова: ${generated.total} записей`);
  log(`Чтение ${BIG_DATA_COUNT} записей через .stream()...`);
  return streamBigData(pool, { log });
}

function memoryChildMode(mode) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [__filename, '--memory-child', mode], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => {
      const line = stdout.split(/\r?\n/).find((item) => item.startsWith('MEMORY_RESULT:'));
      if (code !== 0 || !line) {
        reject(new Error(`memory child failed (${code}): ${stderr || stdout}`));
        return;
      }
      resolve(JSON.parse(line.slice('MEMORY_RESULT:'.length)));
    });
  });
}

async function runMemoryChild(mode) {
  const pool = createPool();
  try {
    const baseline = process.memoryUsage();
    let peakRss = baseline.rss;
    let peakHeap = baseline.heapUsed;
    let count = 0;
    const started = process.hrtime.bigint();
    if (mode === 'buffered') {
      const [rows] = await pool.query('SELECT id, name, group_name, course, grade FROM big_data');
      count = rows.length;
      const memory = process.memoryUsage();
      peakRss = Math.max(peakRss, memory.rss);
      peakHeap = Math.max(peakHeap, memory.heapUsed);
    } else if (mode === 'stream') {
      const stream = getRawPool(pool)
        .query('SELECT id, name, group_name, course, grade FROM big_data')
        .stream();
      await new Promise((resolve, reject) => {
        stream.on('data', () => {
          count += 1;
          const memory = process.memoryUsage();
          if (memory.rss > peakRss) peakRss = memory.rss;
          if (memory.heapUsed > peakHeap) peakHeap = memory.heapUsed;
        });
        stream.on('end', resolve);
        stream.on('error', reject);
      });
    } else {
      throw new Error(`Unknown memory mode: ${mode}`);
    }
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
    const result = {
      mode,
      count,
      elapsedMs,
      baselineRssMb: round(baseline.rss / 1048576, 1),
      peakRssMb: round(peakRss / 1048576, 1),
      deltaRssMb: round((peakRss - baseline.rss) / 1048576, 1),
      deltaHeapMb: round((peakHeap - baseline.heapUsed) / 1048576, 1),
    };
    process.stdout.write(`MEMORY_RESULT:${JSON.stringify(result)}\n`);
    return result;
  } finally {
    await pool.end();
  }
}

async function compareMemoryDemo(pool, log = console.log) {
  log('=== Сравнение памяти: SELECT целиком vs .stream() ===');
  const generated = await ensureBigData(pool, BIG_DATA_COUNT, () => {});
  if (generated.generated > 0) {
    log(`Подготовлено ${generated.total} записей в big_data`);
  }
  const buffered = await memoryChildMode('buffered');
  log(`SELECT целиком (буферизация): строк ${buffered.count}, пик RSS ${buffered.peakRssMb} МБ, прирост +${buffered.deltaRssMb} МБ, heap +${buffered.deltaHeapMb} МБ`);
  const streamed = await memoryChildMode('stream');
  log(`.stream() по кускам: строк ${streamed.count}, пик RSS ${streamed.peakRssMb} МБ, прирост +${streamed.deltaRssMb} МБ, heap +${streamed.deltaHeapMb} МБ`);
  const ratio = streamed.deltaRssMb > 0
    ? round(buffered.deltaRssMb / streamed.deltaRssMb, 2)
    : null;
  const savedPercent = buffered.deltaRssMb > 0
    ? Math.max(0, Math.round((1 - streamed.deltaRssMb / buffered.deltaRssMb) * 100))
    : 0;
  log(`✔ .stream() экономит память: ${savedPercent}%${ratio ? ` (в ${ratio} раз меньше прироста RSS)` : ''}`);
  return { buffered, streamed, ratio, savedPercent };
}

async function ensureTransactionTable(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TX_TABLE} (
      id INT NOT NULL PRIMARY KEY,
      label VARCHAR(100) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await pool.query(`DELETE FROM ${TX_TABLE}`);
}

async function runTransactionDemo(pool, { fail = false } = {}, log = console.log) {
  await ensureTransactionTable(pool);
  log('=== Транзакция ===');
  const connection = await pool.getConnection();
  const baseId = fail ? 479001 : 478001;
  const rows = fail
    ? [
        { id: baseId, label: 'Первый студент' },
        { id: baseId + 1, label: 'Второй студент' },
        { id: baseId, label: 'Дубликат первого' },
      ]
    : [
        { id: baseId, label: 'Первый студент' },
        { id: baseId + 1, label: 'Второй студент' },
      ];
  let committed = false;
  let rolledBack = false;
  let errorCode = null;
  try {
    log('Начало транзакции');
    await connection.beginTransaction();
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      try {
        await connection.query(
          `INSERT INTO ${TX_TABLE} (id, label) VALUES (?, ?)`,
          [row.id, row.label]
        );
        log(`✔ INSERT ${index + 1} выполнен`);
      } catch (error) {
        errorCode = error.code || 'ERROR';
        const reason = error.code === 'ER_DUP_ENTRY' ? 'дубликат' : error.code;
        log(`✖ INSERT ${index + 1} не выполнен (${reason})`);
        throw error;
      }
    }
    await connection.commit();
    committed = true;
    log('Commit выполнен');
  } catch (error) {
    if (!errorCode) errorCode = error.code || 'ERROR';
    try {
      await connection.rollback();
      rolledBack = true;
      log('Rollback выполнен');
    } catch (rollbackError) {
      log(`Ошибка rollback: ${rollbackError.message}`);
    }
  } finally {
    connection.release();
    log('Соединение возвращено в пул');
  }
  const [[countRow]] = await pool.query(`SELECT COUNT(*) AS total FROM ${TX_TABLE}`);
  const total = Number(countRow.total);
  log(`Проверка после ${fail ? 'ROLLBACK' : 'COMMIT'}: записей в таблице = ${total}`);
  return {
    committed,
    rolledBack,
    errorCode,
    total,
    expectedTotal: fail ? 0 : rows.length,
  };
}

async function runSection(section, pool, log = console.log) {
  switch (section) {
    case 'network':
      return demoNetworkError(log);
    case 'auth':
      return demoAuthError(log);
    case 'syntax':
      return demoSyntaxError(pool, log);
    case 'duplicate':
      return demoDuplicateError(pool, log);
    case 'null':
      return demoNullError(pool, log);
    case 'foreign':
      return demoForeignKeyError(pool, log);
    case 'pool':
      return demoPoolErrors(log);
    case 'stream':
      return runStreamDemo(pool, log);
    case 'memory':
      return compareMemoryDemo(pool, log);
    case 'commit':
      return runTransactionDemo(pool, { fail: false }, log);
    case 'rollback':
      return runTransactionDemo(pool, { fail: true }, log);
    case 'all': {
      const results = {};
      results.network = await demoNetworkError(log);
      results.auth = await demoAuthError(log);
      results.syntax = await demoSyntaxError(pool, log);
      results.duplicate = await demoDuplicateError(pool, log);
      results.null = await demoNullError(pool, log);
      results.foreign = await demoForeignKeyError(pool, log);
      results.pool = await demoPoolErrors(log);
      results.stream = await runStreamDemo(pool, log);
      results.memory = await compareMemoryDemo(pool, log);
      results.commit = await runTransactionDemo(pool, { fail: false }, log);
      results.rollback = await runTransactionDemo(pool, { fail: true }, log);
      return results;
    }
    default:
      throw new Error(`Неизвестная секция: ${section}`);
  }
}

function parseSection(argv) {
  const raw = argv.find((arg) => arg.startsWith('--section='));
  if (raw) return raw.split('=')[1];
  const index = argv.indexOf('--section');
  if (index >= 0 && argv[index + 1]) return argv[index + 1];
  return 'all';
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--memory-child') {
    await runMemoryChild(args[1]);
    return;
  }
  const section = parseSection(args);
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
  BIG_DATA_COUNT,
  TX_TABLE,
  demoNetworkError,
  demoAuthError,
  demoSyntaxError,
  demoDuplicateError,
  demoNullError,
  demoForeignKeyError,
  demoPoolErrors,
  buildBigDataRow,
  ensureBigData,
  streamBigData,
  runStreamDemo,
  compareMemoryDemo,
  runMemoryChild,
  ensureTransactionTable,
  runTransactionDemo,
  parseSection,
  runSection,
  main,
};
