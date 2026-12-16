#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №18, задание 1 (базовый уровень).
 * Базовая информация о платформе и архитектуре с помощью модуля os.
 *
 * Запуск:
 *   node lab18/task1/os-info.js
 *   node lab18/task1/os-info.js --platform linux   # демонстрация условного вывода
 */

const os = require('os');
const { GROUP, LAB, platformMessage } = require('../lib/format');
const { getSystemInfo } = require('../lib/collect');

const USAGE = `Использование: node lab18/task1/os-info.js [--platform win32|linux|darwin]

  --platform <id>   показать сообщение для указанной платформы (демонстрация)`;

/** Разбор аргументов: поддерживается только демонстрационный --platform. */
function parseArgs(argv) {
  const options = { platform: null, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--platform') options.platform = argv[i + 1] || null;
  }

  return options;
}

/** Формирует строки отчёта; отдельно от вывода, чтобы можно было тестировать. */
function render(system, platformOverride = null) {
  const platform = platformOverride || system.platform;
  const message = platformMessage(platform);
  const suffix = platformOverride ? ' (демонстрация)' : '';

  return [
    `=== Информация о системе (группа ${GROUP}) ===`,
    `Платформа: ${platform}${suffix}`,
    `Тип ОС: ${system.type}`,
    `Архитектура: ${system.arch}`,
    `Версия ОС: ${system.release}`,
    `Имя хоста: ${system.hostname}`,
    `Время работы: ${system.uptimeText}`,
    message,
  ];
}

function run(argv = [], io = {}, osModule = os) {
  const options = parseArgs(argv);
  const stdout = io.stdout || process.stdout;

  if (options.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }

  const system = getSystemInfo(osModule);
  for (const line of render(system, options.platform)) {
    stdout.write(`${line}\n`);
  }
  return 0;
}

module.exports = { run, render, parseArgs, USAGE, LAB };

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
