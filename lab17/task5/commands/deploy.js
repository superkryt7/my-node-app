'use strict';

const fs = require('fs');
const path = require('path');
const { Command } = require('commander');
const inquirer = require('inquirer');
const { deployProject, ENVIRONMENTS } = require('../services/deploy-service');
const { CliError } = require('../utils/errors');
const { log, success, info } = require('../utils/output');

function detectProjectName(explicitName) {
  if (explicitName) {
    return explicitName;
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    return pkg.name || 'app';
  } catch (error) {
    return 'app';
  }
}

function createDeployCommand() {
  return new Command('deploy')
    .description('развёртывание проекта')
    .option('-e, --env <env>', `окружение: ${ENVIRONMENTS.join(', ')}`, 'production')
    .option('-n, --name <name>', 'имя проекта')
    .option('-f, --force', 'подтвердить развёртывание без вопросов')
    .action(async (options) => {
      let force = Boolean(options.force);

      if (!force && process.stdin.isTTY) {
        const answers = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'confirmed',
            message: `Вы собираетесь развернуть проект в ${options.env}! Продолжить?`,
            default: false,
          },
        ]);
        if (!answers.confirmed) {
          throw new CliError('развёртывание отменено пользователем', { exitCode: 1 });
        }
        force = true;
      }

      const result = deployProject({
        name: detectProjectName(options.name),
        env: options.env,
        force,
      });

      log(success('Развёрнуто успешно'));
      log(info(`URL: ${result.url}`));
    });
}

module.exports = { createDeployCommand };
