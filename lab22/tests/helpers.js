'use strict';

function captureLog() {
  const lines = [];
  const log = (...args) => {
    lines.push(args.map((value) => String(value)).join(' '));
  };
  return { lines, log };
}

async function dropTables(pool, names) {
  for (const name of names) {
    await pool.query(`DROP TABLE IF EXISTS \`${name}\``);
  }
}

async function withPool(pool, callback) {
  try {
    return await callback(pool);
  } finally {
    await pool.end();
  }
}

module.exports = { captureLog, dropTables, withPool };
