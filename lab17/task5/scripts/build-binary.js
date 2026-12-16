'use strict';

/**
 * Сборка автономного бинарника (опционально).
 *
 * Требует установки пакета @yao-pkg/pkg:
 *   npx @yao-pkg/pkg lab17/task5/bin/my-cli.js --target node20-win-x64 --output my-cli.exe
 *
 * Скрипт запускает сборку под текущую платформу. Если пакет недоступен,
 * печатает инструкцию и завершается с кодом 1.
 */

const { spawnSync } = require('child_process');
const path = require('path');

const entry = path.resolve(__dirname, '..', 'bin', 'my-cli.js');
const isWindows = process.platform === 'win32';
const output = isWindows ? 'my-cli.exe' : 'my-cli';
const target = isWindows ? 'node20-win-x64' : 'node20-linux-x64';

console.log(`Сборка автономного бинарника: ${output}`);
console.log(`Точка входа: ${entry}`);

const result = spawnSync(
  isWindows ? 'npx.cmd' : 'npx',
  ['--yes', '@yao-pkg/pkg', entry, '--target', target, '--output', output],
  { stdio: 'inherit', shell: isWindows },
);

if (result.error || result.status !== 0) {
  console.error('Не удалось собрать бинарник. Установите @yao-pkg/pkg и повторите запуск.');
  console.error('Альтернатива: npx @yao-pkg/pkg lab17/task5/bin/my-cli.js --target node20-win-x64');
  process.exitCode = 1;
} else {
  console.log(`Готово: ${output}`);
}
