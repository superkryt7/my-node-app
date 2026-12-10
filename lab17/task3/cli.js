#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №17, задание 3 (продвинутый уровень).
 * Интерактивный режим с библиотекой inquirer:
 *   input, list, checkbox, confirm, password.
 *
 * Интерактивность автоматически отключается, если:
 *   - передан флаг --no-interactive;
 *   - все обязательные данные переданы через флаги;
 *   - данные пришли через stdin (не TTY).
 */

const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const inquirer = require('inquirer');
const { Command } = require('commander');

const VERSION = '1.0.0';

const PROJECT_TYPES = [
  { value: 'web', name: 'Web-приложение' },
  { value: 'cli', name: 'CLI-утилита' },
  { value: 'library', name: 'Библиотека' },
  { value: 'microservice', name: 'Микросервис' },
];

const FEATURES = [
  { value: 'typescript', name: 'TypeScript' },
  { value: 'eslint', name: 'ESLint' },
  { value: 'prettier', name: 'Prettier' },
  { value: 'jest', name: 'Jest' },
];

const TYPE_LABELS = Object.fromEntries(PROJECT_TYPES.map((item) => [item.value, item.name]));
const FEATURE_LABELS = Object.fromEntries(FEATURES.map((item) => [item.value, item.name]));

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

/** Читает данные из stdin (например: echo "my-project" | my-cli init). */
function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve([]);
      return;
    }

    let buffer = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      buffer += chunk;
    });
    process.stdin.on('end', () => {
      resolve(
        buffer
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      );
    });
    process.stdin.on('error', () => resolve([]));
    process.stdin.resume();
  });
}

function ensureProjectDirectory(target, force) {
  if (!fs.existsSync(target)) {
    fs.mkdirSync(target, { recursive: true });
    return;
  }

  const entries = fs.readdirSync(target);
  if (entries.length > 0 && !force) {
    throw new Error(`каталог "${path.basename(target)}" уже существует и не пуст. Используйте --force`);
  }
}

function buildPackageJson(name, type, features) {
  const pkg = {
    name,
    version: '1.0.0',
    private: true,
    type: 'commonjs',
    scripts: {
      start: type === 'cli' ? `node bin/${name}.js` : 'node src/index.js',
      test: features.includes('jest') ? 'jest' : 'node --test',
    },
  };

  if (type === 'cli') {
    pkg.bin = { [name]: `bin/${name}.js` };
  }

  if (features.includes('typescript')) {
    pkg.devDependencies = { ...(pkg.devDependencies || {}), typescript: '^5.4.0' };
  }
  if (features.includes('eslint')) {
    pkg.devDependencies = { ...(pkg.devDependencies || {}), eslint: '^9.0.0' };
  }
  if (features.includes('prettier')) {
    pkg.devDependencies = { ...(pkg.devDependencies || {}), prettier: '^3.2.0' };
  }
  if (features.includes('jest')) {
    pkg.devDependencies = { ...(pkg.devDependencies || {}), jest: '^29.7.0' };
  }

  return pkg;
}

function scaffoldProject({ name, type, features, git, token, baseDir, force }) {
  const target = path.resolve(baseDir || process.cwd(), name);
  ensureProjectDirectory(target, force);

  fs.mkdirSync(path.join(target, 'src'), { recursive: true });
  fs.mkdirSync(path.join(target, 'tests'), { recursive: true });

  const pkg = buildPackageJson(name, type, features);
  fs.writeFileSync(path.join(target, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);

  fs.writeFileSync(
    path.join(target, '.gitignore'),
    ['node_modules/', 'dist/', '.env', '*.log', ''].join('\n'),
  );

  const title = `# ${name}`;
  const readme = [
    title,
    '',
    `Тип проекта: ${TYPE_LABELS[type]}`,
    `Дополнительные опции: ${features.length ? features.map((f) => FEATURE_LABELS[f]).join(', ') : 'нет'}`,
    `Git: ${git ? 'да' : 'нет'}`,
    '',
    '## Запуск',
    '',
    '```bash',
    'npm start',
    '```',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(target, 'README.md'), readme);

  const entry = type === 'cli'
    ? `'use strict';\n\nconsole.log('CLI-утилита ${name} запущена');\n`
    : `'use strict';\n\nfunction main() {\n  console.log('Проект ${name} запущен');\n}\n\nmain();\n`;
  fs.writeFileSync(path.join(target, 'src', 'index.js'), entry);

  if (type === 'cli') {
    fs.mkdirSync(path.join(target, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(target, 'bin', `${name}.js`), `#! /usr/bin/env node\n'use strict';\n\nrequire('../src/index.js');\n`);
  }

  {
    fs.writeFileSync(
      path.join(target, 'tests', 'index.test.js'),
      "const { test } = require('node:test');\nconst assert = require('node:assert');\n\ntest('базовый тест проекта', () => {\n  assert.ok(true);\n});\n",
    );
  }

  if (features.includes('typescript')) {
    fs.writeFileSync(
      path.join(target, 'tsconfig.json'),
      `${JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'commonjs', strict: true, outDir: 'dist' }, include: ['src'] }, null, 2)}\n`,
    );
    fs.writeFileSync(path.join(target, 'src', 'index.ts'), `export const name: string = '${name}';\nconsole.log(\`Проект \${name} запущен\`);\n`);
  }

  if (features.includes('eslint')) {
    fs.writeFileSync(
      path.join(target, 'eslint.config.js'),
      "module.exports = [\n  {\n    files: ['**/*.js'],\n    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs' },\n    rules: { 'no-unused-vars': 'warn' },\n  },\n];\n",
    );
  }

  if (features.includes('prettier')) {
    fs.writeFileSync(path.join(target, '.prettierrc'), '{\n  "singleQuote": true,\n  "printWidth": 100\n}\n');
  }

  if (git) {
    try {
      // eslint-disable-next-line global-require
      const { execFileSync } = require('child_process');
      execFileSync('git', ['init'], { cwd: target, stdio: 'ignore' });
    } catch (error) {
      // Git может быть не установлен — инициализация проекта не должна падать.
    }
  }

  return { name, type, features, git, token, path: target };
}

function printSummary(project) {
  const lines = [
    chalk.green(`✔ Проект "${project.name}" успешно инициализирован!`),
    `Тип: ${TYPE_LABELS[project.type]}`,
    `Опции: ${project.features.length ? project.features.map((f) => FEATURE_LABELS[f]).join(', ') : 'нет'}`,
    `Git: ${project.git ? 'да' : 'нет'}`,
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

function createInitCommand() {
  return new Command('init')
    .description('интерактивная инициализация проекта')
    .option('-n, --name <name>', 'название проекта')
    .option('-t, --type <type>', 'тип проекта: web, cli, library, microservice')
    .option('--typescript', 'добавить TypeScript')
    .option('--eslint', 'добавить ESLint')
    .option('--prettier', 'добавить Prettier')
    .option('--jest', 'добавить Jest')
    .option('--git', 'использовать Git')
    .option('--no-git', 'не использовать Git')
    .option('--token <token>', 'токен доступа')
    .option('--dir <path>', 'каталог, в котором создать проект')
    .option('--force', 'перезаписать существующий каталог')
    .option('--no-interactive', 'неинтерактивный режим (для CI/CD)')
    .action(async (options) => {
      const rawArgs = process.argv.slice(2);
      const gitFlag = rawArgs.includes('--git')
        ? true
        : rawArgs.includes('--no-git')
          ? false
          : undefined;

      let name = options.name;
      let type = options.type;

      const nonInteractive = options.interactive === false;
      const needsStdin = (!process.stdin.isTTY) && (!name || !type);

      // Данные из конвейера: первая строка — имя, вторая — тип.
      if (needsStdin) {
        const lines = await readStdin();
        if (!name && lines.length > 0) {
          name = lines[0];
        }
        if (!type && lines.length > 1) {
          type = lines[1];
        }
      }

      if (nonInteractive) {
        if (!name) {
          fail('Ошибка: в неинтерактивном режиме необходимо указать --name и --type');
          return;
        }
        if (!type) {
          fail('Ошибка: недостаточно данных. Укажите --type');
          return;
        }
      }

      let features = FEATURES.map((item) => item.value).filter((value) => options[value]);
      let git = gitFlag;
      let token = options.token;

      const canPrompt = !nonInteractive && Boolean(process.stdin.isTTY);
      if (canPrompt && (!name || !type || features.length === 0 || git === undefined || token === undefined)) {
        const answers = await inquirer.prompt([
          {
            type: 'input',
            name: 'name',
            message: 'Введите название проекта:',
            when: !name,
            validate: (value) => (/^[a-z0-9][a-z0-9-_]*$/i.test(value) ? true : 'Латиница, цифры, дефис или подчёркивание'),
          },
          {
            type: 'list',
            name: 'type',
            message: 'Выберите тип проекта:',
            choices: PROJECT_TYPES,
            when: !type,
          },
          {
            type: 'checkbox',
            name: 'features',
            message: 'Выберите дополнительные опции:',
            choices: FEATURES,
            when: features.length === 0,
          },
          {
            type: 'confirm',
            name: 'git',
            message: 'Использовать Git?',
            default: true,
            when: git === undefined,
          },
          {
            type: 'password',
            name: 'token',
            message: 'Введите токен доступа:',
            mask: '*',
            when: token === undefined,
          },
        ]);

        name = name || answers.name;
        type = type || answers.type;
        features = features.length ? features : answers.features || [];
        git = git === undefined ? answers.git : git;
        token = token === undefined ? answers.token : token;
      }

      if (!name) {
        fail('Ошибка: недостаточно данных. Укажите --name');
        return;
      }
      if (!type) {
        fail('Ошибка: недостаточно данных. Укажите --type');
        return;
      }
      if (!TYPE_LABELS[type]) {
        fail(`Ошибка: неизвестный тип проекта "${type}". Допустимые значения: ${Object.keys(TYPE_LABELS).join(', ')}`);
        return;
      }
      if (git === undefined) {
        git = false;
      }

      try {
        const project = scaffoldProject({
          name,
          type,
          features,
          git,
          token,
          baseDir: options.dir,
          force: Boolean(options.force),
        });
        printSummary(project);
      } catch (error) {
        fail(`Ошибка: ${error.message}`);
      }
    });
}

function buildProgram() {
  const program = new Command();
  program
    .name('my-cli')
    .description('CLI-приложение для лабораторной работы №17 (интерактивный режим)')
    .version(VERSION, '-V, --version', 'output the version number');
  program.addCommand(createInitCommand());
  return program;
}

module.exports = { buildProgram, scaffoldProject, readStdin };

if (require.main === module) {
  buildProgram().parseAsync(process.argv);
}
