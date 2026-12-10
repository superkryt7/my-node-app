#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №17, задание 4 (сложный уровень).
 * Форматированный вывод: chalk (цвета), ora (спиннеры), cli-progress (прогресс-бары).
 *
 * Правила:
 *   - данные и результаты -> stdout;
 *   - логи, предупреждения, ошибки -> stderr;
 *   - принцип "Silence is Golden": при успехе и перенаправлении stdout
 *     в файл программа не выводит ничего лишнего.
 */

const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const ora = require('ora');
const { SingleBar, Presets } = require('cli-progress');
const { Command } = require('commander');

const VERSION = '1.0.0';

const supportsColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = supportsColor ? chalk : new chalk.Instance({ level: 0 });

function writeLog(line) {
  process.stderr.write(`${line}\n`);
}

function success(message) {
  return paint.green(`✔ ${message}`);
}

function warning(message) {
  return paint.yellow(`⚠ ${message}`);
}

function failure(message) {
  return paint.red(`✖ ${message}`);
}

function describeFile(absolutePath) {
  const stats = fs.statSync(absolutePath);
  const info = { path: absolutePath, size: stats.size };
  if (stats.size <= 1024 * 1024) {
    try {
      const content = fs.readFileSync(absolutePath, 'utf8');
      info.lines = content.split(/\r?\n/).length;
    } catch (error) {
      info.lines = null;
    }
  }
  return info;
}

async function processFiles(files, options) {
  const stdoutIsTTY = Boolean(process.stdout.isTTY);
  const stderrIsTTY = Boolean(process.stderr.isTTY);

  const spinner = stderrIsTTY
    ? ora({
        text: 'Поиск файлов...',
        stream: process.stderr,
        isEnabled: true,
        color: 'cyan',
      }).start()
    : null;

  const found = [];
  const missing = [];

  for (const file of files) {
    const absolute = path.resolve(file);
    if (fs.existsSync(absolute) && fs.statSync(absolute).isFile()) {
      found.push({ file, absolute });
    } else {
      missing.push(file);
    }
  }

  if (spinner) {
    if (missing.length === 0) {
      spinner.succeed(`Файлы найдены (${found.length} шт.)`);
    } else {
      spinner.warn(`Файлы найдены (${found.length} из ${files.length})`);
    }
  }
  for (const file of missing) {
    writeLog(warning(`Файл ${file} не найден`));
  }

  const processed = [];

  if (found.length > 1 && stderrIsTTY) {
    const bar = new SingleBar(
      {
        format: 'Обработка файлов... [{bar}] {percentage}% | {value}/{total} | ETA: {eta_formatted}',
        stream: process.stderr,
        hideCursor: true,
        clearOnComplete: true,
      },
      Presets.shades_classic,
    );
    bar.start(found.length, 0);
    for (const item of found) {
      processed.push({ ...describeFile(item.absolute), file: item.file, status: 'ok' });
      bar.increment();
      await new Promise((resolve) => setImmediate(resolve));
    }
    bar.stop();
  } else {
    for (const item of found) {
      processed.push({ ...describeFile(item.absolute), file: item.file, status: 'ok' });
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  const payload = {
    total: files.length,
    processedCount: processed.length,
    skippedCount: missing.length,
    files: processed,
    skipped: missing.map((file) => ({ file, status: 'missing' })),
  };

  // Данные всегда уходят в stdout.
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);

  if (options.output) {
    const absoluteOutput = path.resolve(options.output);
    fs.mkdirSync(path.dirname(absoluteOutput), { recursive: true });
    fs.writeFileSync(absoluteOutput, `${JSON.stringify(payload, null, 2)}\n`);
  }

  // Логи успеха выводятся только в интерактивном терминале (Silence is Golden).
  if (stdoutIsTTY) {
    if (missing.length === 0) {
      writeLog(success('Обработка завершена'));
    } else {
      for (const item of processed) {
        writeLog(success(`Файл ${item.file} обработан`));
      }
    }
    if (options.output) {
      writeLog(paint.blue(`Результат сохранён: ${options.output}`));
    }
  }

  if (missing.length > 0) {
    writeLog(warning(`Обработано ${processed.length} файл(ов) из ${files.length}`));
    process.exitCode = 1;
  }

  return payload;
}

function createProcessCommand() {
  return new Command('process')
    .description('обработать список файлов и вывести результат в JSON')
    .requiredOption('--files <files...>', 'список файлов для обработки')
    .option('-o, --output <path>', 'сохранить результат в файл')
    .action(async (options) => {
      if (!options.files || options.files.length === 0) {
        writeLog(failure('Ошибка: не указаны файлы. Используйте --files <files...>'));
        process.exitCode = 1;
        return;
      }
      await processFiles(options.files, options);
    });
}

function buildProgram() {
  const program = new Command();
  program
    .name('my-cli')
    .description('CLI-приложение для лабораторной работы №17 (форматированный вывод)')
    .version(VERSION, '-V, --version', 'output the version number');
  program.addCommand(createProcessCommand());
  return program;
}

module.exports = { buildProgram, processFiles };

if (require.main === module) {
  buildProgram().parseAsync(process.argv);
}
