'use strict';

const { Command } = require('commander');

/**
 * Демонстрационная команда для проверки глобальных обработчиков
 * uncaughtException / unhandledRejection.
 */
function createCrashCommand() {
  return new Command('crash')
    .description('проверка обработки непредвиденной ошибки (демо)')
    .option('--rejection', 'вызвать unhandledRejection вместо uncaughtException')
    .action((options) => {
      if (options.rejection) {
        Promise.reject(new Error('демонстрационный unhandledRejection'));
        return;
      }

      setTimeout(() => {
        throw new Error('демонстрационная непредвиденная ошибка');
      }, 0);
    });
}

module.exports = { createCrashCommand };
