'use strict';

const path = require('path');
const { Command } = require('commander');
const { createInitCommand } = require('./commands/init');
const { createBuildCommand } = require('./commands/build');
const { createTestCommand } = require('./commands/test');
const { createDeployCommand } = require('./commands/deploy');
const { createCrashCommand } = require('./commands/crash');

const rootPackage = require(path.resolve(__dirname, '..', '..', 'package.json'));

/**
 * Точка сборки CLI: commander здесь только "тонкий" слой,
 * который маппит флаги в объекты опций и вызывает сервисы.
 */
function buildProgram() {
  const program = new Command();

  program
    .name('my-cli')
    .description('Полноценное CLI-приложение лабораторной работы №17')
    .version(rootPackage.version || '1.0.0', '-V, --version', 'output the version number')
    .option('-v, --verbose', 'подробный вывод');

  program.addCommand(createInitCommand());
  program.addCommand(createBuildCommand());
  program.addCommand(createTestCommand());
  program.addCommand(createDeployCommand());
  program.addCommand(createCrashCommand());

  return program;
}

module.exports = { buildProgram };
