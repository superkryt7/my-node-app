'use strict';

const path = require('path');
const { Command } = require('commander');
const { buildProject } = require('../services/build-service');
const { log, success, info, verbose } = require('../utils/output');

function createBuildCommand() {
  return new Command('build')
    .description('сборка проекта')
    .option('-c, --config <path>', 'путь к файлу конфигурации', 'config.json')
    .option('--dry-run', 'показать что будет сделано без выполнения')
    .action((options, command) => {
      const globals = command.optsWithGlobals();

      verbose(Boolean(globals.verbose), `Конфигурация: ${path.resolve(options.config)}`);

      const result = buildProject({
        configPath: options.config,
        dryRun: Boolean(options.dryRun),
      });

      if (result.dryRun) {
        log(info(`[DRY-RUN] Будет собрано: ${result.output}`));
        log(info('[DRY-RUN] Действия не выполнены (режим проверки)'));
        return;
      }

      log(success(`Сборка завершена за ${result.durationMs}ms`));
      log(`Результат: ${result.output}`);
      log(`Размер: ${result.size} байт`);
    });
}

module.exports = { createBuildCommand };
