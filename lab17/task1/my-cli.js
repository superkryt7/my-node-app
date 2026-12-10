#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №17, задание 1 (базовый уровень).
 * Простое CLI-приложение с позиционными аргументами без внешних библиотек.
 *
 * Жизненный цикл:
 *   initialize() -> execute() -> finalize()
 *   успех  -> код возврата 0
 *   ошибка -> код возврата 1
 */

const APP_NAME = 'my-cli';
const VERSION = '1.0.0';
const GROUP = '478';
const STUDENT = 'Супринович Владислав Вадимович';
const LAB = '№17';

const HELP = `Использование: ${APP_NAME} <команда> [аргументы]

Доступные команды:
  greet <имя>    - поприветствовать пользователя
  info           - вывести информацию о группе

Глобальные опции:
  -h, --help     показать справку
  -V, --version  показать версию`;

/**
 * Инициализация: разбор аргументов командной строки.
 */
function initialize(argv) {
  const [command, ...rest] = argv;
  return { command, args: rest };
}

/**
 * Логика: выполняет команду и возвращает код возврата вместе с текстом вывода.
 * Ничего не пишет в потоки напрямую — это делает finalize().
 */
function execute(context) {
  const { command, args } = context;

  // Справка выводится при запуске без аргументов.
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    return { code: 0, stdout: [HELP], stderr: [] };
  }

  if (command === '--version' || command === '-V' || command === 'version') {
    return { code: 0, stdout: [VERSION], stderr: [] };
  }

  if (command === 'greet') {
    const name = args.join(' ').trim();
    if (!name) {
      return {
        code: 1,
        stdout: [],
        stderr: [
          'Ошибка: не указано имя',
          `Для справки используйте: ${APP_NAME} --help`,
        ],
      };
    }
    return {
      code: 0,
      stdout: [`Привет, ${name}! Добро пожаловать в CLI-приложение группы ${GROUP}.`],
      stderr: [],
    };
  }

  if (command === 'info') {
    return {
      code: 0,
      stdout: [
        `Группа: ${GROUP}`,
        `Студент: ${STUDENT}`,
        `Лабораторная работа: ${LAB}`,
        `Дата: ${new Date().toISOString().slice(0, 10)}`,
      ],
      stderr: [],
    };
  }

  return {
    code: 1,
    stdout: [],
    stderr: [
      `Ошибка: неизвестная команда "${command}"`,
      `Для справки используйте: ${APP_NAME} --help`,
    ],
  };
}

/**
 * Завершение: выводит накопленный результат в нужные потоки.
 */
function finalize(io, result) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;

  for (const line of result.stdout) {
    stdout.write(`${line}\n`);
  }
  for (const line of result.stderr) {
    stderr.write(`${line}\n`);
  }
  return result.code;
}

/**
 * Полный цикл выполнения. Возвращает код возврата, не вызывает process.exit().
 */
function run(argv = [], io = {}) {
  const context = initialize(argv);
  const result = execute(context);
  return finalize(io, result);
}

module.exports = { run, initialize, execute, finalize, HELP, VERSION };

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
