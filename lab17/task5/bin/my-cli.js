#! /usr/bin/env node
'use strict';

/**
 * Точка входа CLI-приложения (задание 5).
 * Здесь же устанавливаются глобальные обработчики непредвиденных ошибок.
 */

const { buildProgram } = require('../cli');
const { handleFatal } = require('../utils/logger');

process.on('uncaughtException', handleFatal);
process.on('unhandledRejection', (reason) => {
  handleFatal(reason instanceof Error ? reason : new Error(String(reason)));
});

buildProgram()
  .parseAsync(process.argv)
  .catch(handleFatal);
