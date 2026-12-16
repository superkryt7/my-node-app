'use strict';

const { spawnSync } = require('child_process');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

/** Запускает скрипт в отдельном процессе с отключёнными цветами. */
function run(script, args = [], options = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    cwd: options.cwd || REPO_ROOT,
    env: { ...process.env, NO_COLOR: '1', ...(options.env || {}) },
    input: options.input,
    timeout: options.timeout || 30000,
  });
}

module.exports = { run, REPO_ROOT };
