#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №17, задание 2 (средний уровень).
 * Работа с опциями и флагами через библиотеку commander.
 */

const fs = require('fs');
const path = require('path');
const { Command } = require('commander');

const VERSION = '1.0.0';
const TYPES = ['html', 'pdf', 'json', 'csv'];
const EXTENSIONS = { html: 'html', pdf: 'pdf', json: 'json', csv: 'csv' };

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function verbose(enabled, message) {
  if (enabled) {
    process.stderr.write(`[VERBOSE] ${message}\n`);
  }
}

function reportPayload() {
  return {
    title: 'Laboratory work No. 17',
    student: 'Suprinovich Vladislav Vadimovich',
    group: '478',
    createdAt: new Date().toISOString(),
  };
}

function escapePdf(text) {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Собирает минимальный корректный PDF-файл с текстовым содержимым. */
function buildPdf(lines) {
  const content = ['BT', '/F1 16 Tf', '72 760 Td', '22 TL'];
  for (const line of lines) {
    content.push(`(${escapePdf(line)}) Tj T*`);
  }
  content.push('ET');
  const stream = content.join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
      '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

function renderReport(type) {
  const payload = reportPayload();

  if (type === 'json') {
    return `${JSON.stringify(payload, null, 2)}\n`;
  }

  if (type === 'csv') {
    return [
      'title,student,group,createdAt',
      `"${payload.title}","${payload.student}",${payload.group},${payload.createdAt}`,
      '',
    ].join('\n');
  }

  if (type === 'html') {
    return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <title>${payload.title}</title>
</head>
<body>
  <h1>${payload.title}</h1>
  <p>Студент: ${payload.student}</p>
  <p>Группа: ${payload.group}</p>
  <p>Дата: ${payload.createdAt}</p>
</body>
</html>
`;
  }

  return buildPdf([
    'Laboratory work No. 17',
    'CLI applications research',
    `Student: ${payload.student}`,
    `Group: ${payload.group}`,
    `Date: ${payload.createdAt}`,
  ]);
}

function resolveOutput(output, type) {
  if (output) {
    return output;
  }
  return `./output.${EXTENSIONS[type] || 'txt'}`;
}

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) {
    return [];
  }
  const header = lines.shift().split(',').map((cell) => cell.trim());
  return lines.map((line) => {
    const cells = line.split(',');
    const row = {};
    header.forEach((key, index) => {
      row[key] = (cells[index] === undefined ? '' : cells[index]).trim();
    });
    return row;
  });
}

function toCsv(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return '';
  }
  const header = Object.keys(rows[0]);
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(header.map((key) => String(row[key] === undefined ? '' : row[key])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function createGenerateCommand() {
  return new Command('generate')
    .description('сгенерировать отчёт')
    .option('-t, --type <type>', 'тип отчёта (по умолчанию: "html")', 'html')
    .option('-o, --output <path>', 'путь для сохранения')
    .option('-f, --force', 'перезаписать существующий файл')
    .option('--dry-run', 'показать что будет сделано без выполнения')
    .action((options, command) => {
      const globals = command.optsWithGlobals();
      const type = String(options.type || '').toLowerCase();

      if (!TYPES.includes(type)) {
        fail(`Ошибка: недопустимый тип отчёта "${options.type}". Допустимые значения: ${TYPES.join(', ')}`);
        return;
      }

      const output = resolveOutput(options.output, type);
      verbose(globals.verbose, 'Запуск генерации отчёта...');
      verbose(globals.verbose, `Тип отчёта: ${type}`);
      verbose(globals.verbose, `Путь сохранения: ${output}`);

      if (options.dryRun) {
        process.stdout.write(`[DRY-RUN] Будет сгенерирован отчёт типа: ${type}\n`);
        process.stdout.write(`[DRY-RUN] Файл будет сохранён в: ${output}\n`);
        process.stdout.write('[DRY-RUN] Действия не выполнены (режим проверки)\n');
        return;
      }

      const absolute = path.resolve(output);
      if (fs.existsSync(absolute) && !options.force) {
        fail(`Ошибка: файл "${output}" уже существует. Используйте --force для перезаписи`);
        return;
      }

      const content = renderReport(type);
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.writeFileSync(absolute, content);
      process.stdout.write(`Отчёт успешно сгенерирован: ${output}\n`);
    });
}

function createConvertCommand() {
  return new Command('convert')
    .description('конвертировать файл')
    .requiredOption('-i, --input <path>', 'входной файл')
    .option('-o, --output <path>', 'выходной файл')
    .option('-f, --format <format>', 'формат результата: json или csv')
    .option('--force', 'перезаписать существующий файл')
    .action((options, command) => {
      const globals = command.optsWithGlobals();
      const input = path.resolve(options.input);

      if (!fs.existsSync(input)) {
        fail(`Ошибка: входной файл "${options.input}" не найден`);
        return;
      }

      const inputFormat = path.extname(input).slice(1).toLowerCase() === 'csv' ? 'csv' : 'json';
      const format = String(options.format || (inputFormat === 'csv' ? 'json' : 'csv')).toLowerCase();
      if (!['json', 'csv'].includes(format)) {
        fail(`Ошибка: недопустимый формат "${options.format}". Допустимые значения: json, csv`);
        return;
      }

      const output = options.output
        || path.join(path.dirname(input), `${path.basename(input, path.extname(input))}.${format}`);
      const absoluteOutput = path.resolve(output);

      if (fs.existsSync(absoluteOutput) && !options.force) {
        fail(`Ошибка: файл "${output}" уже существует. Используйте --force для перезаписи`);
        return;
      }

      const raw = fs.readFileSync(input, 'utf8');
      let result;
      if (inputFormat === 'csv') {
        result = `${JSON.stringify(parseCsv(raw), null, 2)}\n`;
      } else {
        result = toCsv(JSON.parse(raw));
      }

      verbose(globals.verbose, `Конвертация ${inputFormat} -> ${format}`);
      fs.mkdirSync(path.dirname(absoluteOutput), { recursive: true });
      fs.writeFileSync(absoluteOutput, result);
      process.stdout.write(`Файл сконвертирован: ${output}\n`);
    });
}

function buildProgram() {
  const program = new Command();

  program
    .name('my-cli')
    .description('CLI-приложение для лабораторной работы №17')
    .version(VERSION, '-V, --version', 'output the version number')
    .option('-v, --verbose', 'подробный вывод');

  program.addCommand(createGenerateCommand());
  program.addCommand(createConvertCommand());

  return program;
}

module.exports = {
  buildProgram,
  renderReport,
  buildPdf,
  parseCsv,
  toCsv,
  TYPES,
};

if (require.main === module) {
  buildProgram().parse(process.argv);
}
