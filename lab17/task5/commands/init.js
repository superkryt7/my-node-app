'use strict';

const { Command } = require('commander');
const { initProject, TYPES } = require('../services/project-service');
const { log, success, info } = require('../utils/output');

function createInitCommand() {
  return new Command('init')
    .description('инициализация проекта')
    .option('-n, --name <name>', 'название проекта')
    .option('-t, --type <type>', `тип проекта: ${Object.keys(TYPES).join(', ')}`)
    .option('--typescript', 'добавить TypeScript')
    .option('--eslint', 'добавить ESLint')
    .option('--prettier', 'добавить Prettier')
    .option('--jest', 'добавить Jest')
    .option('--git', 'инициализировать Git-репозиторий')
    .option('--token <token>', 'токен доступа')
    .option('--force', 'перезаписать существующий пустой каталог')
    .action((options, command) => {
      const globals = command.optsWithGlobals();
      const features = ['typescript', 'eslint', 'prettier', 'jest'].filter((feature) => options[feature]);

      const project = initProject(
        {
          name: options.name,
          type: options.type,
          features,
          git: Boolean(options.git),
          token: options.token,
        },
        { force: Boolean(options.force) },
      );

      log(success(`Проект "${project.name}" создан`));
      log(info(`Тип: ${TYPES[project.type]}`));
      log(`Опции: ${project.features.length ? project.features.join(', ') : 'нет'}`);
      log(`Git: ${project.git ? 'да' : 'нет'}`);
      log(`Каталог: ${project.path}`);
      log('Проект готов к работе!');

      if (globals.verbose) {
        log(`[VERBOSE] Созданы файлы: package.json, README.md, src/, tests/, .gitignore`);
      }
    });
}

module.exports = { createInitCommand };
