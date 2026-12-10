'use strict';

const path = require('path');
const { Command } = require('commander');
const { runTests, collectTestFiles } = require('../services/test-service');
const { log, success, verbose } = require('../utils/output');

function createTestCommand() {
  return new Command('test')
    .description('запуск тестов')
    .option('--dry-run', 'показать список тестовых файлов без запуска')
    .action((options, command) => {
      const globals = command.optsWithGlobals();

      if (options.dryRun) {
        const files = collectTestFiles(path.resolve(process.cwd(), 'tests'));
        log(`[DRY-RUN] Найдено тестовых файлов: ${files.length}`);
        return;
      }

      const result = runTests();

      verbose(Boolean(globals.verbose), `Тестовые файлы: ${result.files.join(', ')}`);
      log(success(`Пройдено: ${result.passed}/${result.total} тестов`));
      log(success(`Покрытие: ${result.coverage}%`));
    });
}

module.exports = { createTestCommand };
