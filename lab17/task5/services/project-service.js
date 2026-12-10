'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CliError, ValidationError } = require('../utils/errors');

const TYPES = {
  web: 'Web-приложение',
  cli: 'CLI-утилита',
  library: 'Библиотека',
  microservice: 'Микросервис',
};

const FEATURES = {
  typescript: 'TypeScript',
  eslint: 'ESLint',
  prettier: 'Prettier',
  jest: 'Jest',
};

function normalizeOptions(options = {}) {
  const name = String(options.name || '').trim();

  if (!name) {
    throw new ValidationError('не указано название проекта', {
      hint: 'Используйте --name <name>',
    });
  }
  if (!/^[a-z0-9][a-z0-9-_]{0,63}$/i.test(name)) {
    throw new ValidationError(`некорректное название проекта "${name}"`, {
      hint: 'Используйте латиницу, цифры, дефис и подчёркивание',
    });
  }

  const type = options.type;
  if (!TYPES[type]) {
    throw new ValidationError(`неизвестный тип проекта "${type || ''}"`, {
      hint: `Допустимые значения: ${Object.keys(TYPES).join(', ')}`,
    });
  }

  const features = (options.features || []).filter((feature) => FEATURES[feature]);

  return {
    name,
    type,
    features,
    git: Boolean(options.git),
    token: options.token || '',
  };
}

function writeProjectFiles(target, project) {
  fs.mkdirSync(path.join(target, 'src'), { recursive: true });
  fs.mkdirSync(path.join(target, 'tests'), { recursive: true });

  const pkg = {
    name: project.name,
    version: '1.0.0',
    private: true,
    type: 'commonjs',
    scripts: {
      start: project.type === 'cli' ? `node bin/${project.name}.js` : 'node src/index.js',
      test: project.features.includes('jest') ? 'jest' : 'node --test',
    },
  };

  if (project.type === 'cli') {
    pkg.bin = { [project.name]: `bin/${project.name}.js` };
  }

  const devDependencies = {};
  if (project.features.includes('typescript')) devDependencies.typescript = '^5.4.0';
  if (project.features.includes('eslint')) devDependencies.eslint = '^9.0.0';
  if (project.features.includes('prettier')) devDependencies.prettier = '^3.2.0';
  if (project.features.includes('jest')) devDependencies.jest = '^29.7.0';
  if (Object.keys(devDependencies).length > 0) {
    pkg.devDependencies = devDependencies;
  }

  fs.writeFileSync(path.join(target, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
  fs.writeFileSync(path.join(target, '.gitignore'), 'node_modules/\ndist/\n.env\n*.log\n');

  const featuresText = project.features.length
    ? project.features.map((feature) => FEATURES[feature]).join(', ')
    : 'нет';

  fs.writeFileSync(
    path.join(target, 'README.md'),
    [
      `# ${project.name}`,
      '',
      `Тип проекта: ${TYPES[project.type]}`,
      `Опции: ${featuresText}`,
      `Git: ${project.git ? 'да' : 'нет'}`,
      '',
      '## Запуск',
      '',
      '```bash',
      'npm start',
      '```',
      '',
    ].join('\n'),
  );

  const entry = project.type === 'cli'
    ? `'use strict';\n\nconsole.log('CLI-утилита ${project.name} запущена');\n`
    : `'use strict';\n\nfunction main() {\n  console.log('Проект ${project.name} запущен');\n}\n\nmain();\n`;
  fs.writeFileSync(path.join(target, 'src', 'index.js'), entry);

  if (project.type === 'cli') {
    fs.mkdirSync(path.join(target, 'bin'), { recursive: true });
    fs.writeFileSync(
      path.join(target, 'bin', `${project.name}.js`),
      `#! /usr/bin/env node\n'use strict';\n\nrequire('../src/index.js');\n`,
    );
  }

  fs.writeFileSync(
    path.join(target, 'tests', 'index.test.js'),
    "const { test } = require('node:test');\nconst assert = require('node:assert');\n\ntest('базовый тест проекта', () => {\n  assert.ok(true);\n});\n",
  );

  if (project.features.includes('typescript')) {
    fs.writeFileSync(
      path.join(target, 'tsconfig.json'),
      `${JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'commonjs', strict: true, outDir: 'dist' }, include: ['src'] }, null, 2)}\n`,
    );
  }
  if (project.features.includes('eslint')) {
    fs.writeFileSync(
      path.join(target, 'eslint.config.js'),
      "module.exports = [\n  {\n    files: ['**/*.js'],\n    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs' },\n    rules: { 'no-unused-vars': 'warn' },\n  },\n];\n",
    );
  }
  if (project.features.includes('prettier')) {
    fs.writeFileSync(path.join(target, '.prettierrc'), '{\n  "singleQuote": true,\n  "printWidth": 100\n}\n');
  }
}

/**
 * Создаёт проект по паттерну "Команда": сервис не знает о commander и потоках.
 * @returns {{name:string,type:string,features:string[],git:boolean,path:string}}
 */
function initProject(options, { cwd = process.cwd(), force = false } = {}) {
  const project = normalizeOptions(options);
  const target = path.resolve(cwd, project.name);

  if (fs.existsSync(target)) {
    if (force) {
      const entries = fs.readdirSync(target);
      if (entries.length > 0) {
        throw new CliError(`каталог "${project.name}" уже существует`, {
          hint: 'Используйте --force только для осознанной перезаписи',
          details: target,
        });
      }
    } else {
      throw new CliError(`каталог "${project.name}" уже существует`, {
        hint: 'Укажите другое имя или используйте --force',
        details: target,
      });
    }
  }

  writeProjectFiles(target, project);

  if (project.git) {
    try {
      execFileSync('git', ['init'], { cwd: target, stdio: 'ignore' });
    } catch (error) {
      // Git не установлен — это не критично для инициализации проекта.
    }
  }

  return { ...project, path: target };
}

module.exports = { initProject, normalizeOptions, TYPES, FEATURES };
