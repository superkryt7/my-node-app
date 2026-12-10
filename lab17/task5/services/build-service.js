'use strict';

const fs = require('fs');
const path = require('path');
const { readConfig } = require('./config-service');
const { CliError } = require('../utils/errors');

/**
 * Сборка проекта. В демонстрационных целях создаёт dist/<name>.js.
 * @returns {{dryRun:boolean,output:string,size:number,durationMs:number}}
 */
function buildProject({ configPath = 'config.json', cwd = process.cwd(), dryRun = false } = {}) {
  const started = process.hrtime.bigint();

  const config = readConfig(path.resolve(cwd, configPath));
  const name = config.name || 'app';
  const outDir = path.resolve(cwd, config.outDir || 'dist');
  const output = path.join(outDir, `${name}.js`);

  if (dryRun) {
    return { dryRun: true, output, size: 0, durationMs: 0 };
  }

  const banner = [
    '// Сгенерировано CLI-приложением my-cli (лабораторная работа №17)',
    `// Проект: ${name}`,
    `// Версия: ${config.version || '1.0.0'}`,
    `// Дата сборки: ${new Date().toISOString()}`,
    `module.exports = ${JSON.stringify({ name, version: config.version || '1.0.0' })};`,
    '',
  ].join('\n');

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(output, banner);

  const durationMs = Number(process.hrtime.bigint() - started) / 1e6;

  if (config.entry && !fs.existsSync(path.resolve(cwd, config.entry))) {
    throw new CliError(`точка входа "${config.entry}" не найдена`, {
      hint: 'Проверьте поле entry в конфигурации',
      details: path.resolve(cwd, config.entry),
    });
  }

  return {
    dryRun: false,
    output,
    size: fs.statSync(output).size,
    durationMs: Math.round(durationMs * 10) / 10,
  };
}

module.exports = { buildProject };
