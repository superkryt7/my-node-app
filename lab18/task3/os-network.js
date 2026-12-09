#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №18, задание 3 (продвинутый уровень).
 * Сетевые интерфейсы и информация о текущем пользователе.
 *
 * Запуск:
 *   node lab18/task3/os-network.js
 *   node lab18/task3/os-network.js --only network
 *   node lab18/task3/os-network.js --only user
 *   node lab18/task3/os-network.js --demo-mask AA:BB:CC:DD:EE:FF
 *   node lab18/task3/os-network.js --demo-uid 0   # демонстрация проверки root
 */

const os = require('os');
const { GROUP, STUDY_GROUP, maskMac } = require('../lib/format');
const { getNetworkInfo, getUserInfo } = require('../lib/collect');

const USAGE = `Использование: node lab18/task3/os-network.js [опции]

  --only <network|user>      вывести только выбранный раздел
  --demo-mask <MAC>          показать маскирование указанного MAC-адреса
  --demo-uid <число>         смоделировать UID для проверки root
  -h, --help                 показать эту справку`;

function parseArgs(argv) {
  const options = { only: 'all', demoMask: null, demoUid: null, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--only') options.only = argv[i + 1] || 'all';
    else if (arg === '--demo-mask') options.demoMask = argv[i + 1] || null;
    else if (arg === '--demo-uid') options.demoUid = Number(argv[i + 1]);
  }

  return options;
}

function formatFamily(family) {
  return family === 4 ? 'IPv4' : family === 6 ? 'IPv6' : String(family);
}

/** Раздел «Сетевые интерфейсы». */
function renderNetwork(network) {
  const lines = ['=== Сетевые интерфейсы ==='];

  for (const item of network.interfaces) {
    lines.push(`Интерфейс: ${item.name}`);
    lines.push(`  IPv4: ${item.ipv4 || 'нет'}`);
    lines.push(`  IPv6: ${item.ipv6 || 'нет'}`);
    lines.push(`  MAC: ${item.mac}`);
    lines.push(`  Внутренний: ${item.internal ? 'да' : 'нет'}`);
  }

  lines.push(`Всего интерфейсов: ${network.count}`);
  lines.push(
    network.primary
      ? `Основной интерфейс: ${network.primary.name} (${network.primary.ipv4})`
      : 'Основной интерфейс: не найден',
  );
  return lines;
}

/** Раздел «Информация о пользователе». */
function renderUser(user, demoUid = null) {
  const demo = Number.isInteger(demoUid) && demoUid >= 0;
  const uid = demo ? demoUid : user.uid;
  const isRoot = uid === 0;

  const lines = [
    '=== Информация о пользователе ===',
    `Имя пользователя: ${user.username}`,
    `UID: ${uid === null ? 'недоступно (Windows)' : uid}`,
    `GID: ${user.gid === null ? 'недоступно (Windows)' : user.gid}`,
    `Домашняя директория: ${user.homedir}`,
    `Оболочка: ${user.shell}`,
    `Группа: ${GROUP} (учебная ${STUDY_GROUP})`,
  ];

  if (demo) lines.push(`Демонстрация: UID=${uid} (проверка root)`);
  if (!user.isUnix && !demo) lines.push('Проверка root: не требуется (Windows)');
  else lines.push(`Проверка root: ${isRoot ? 'да — пользователь root' : 'нет — обычный пользователь'}`);

  return lines;
}

/** Демонстрация маскирования MAC на вымышленном адресе. */
function renderMaskDemo(mac) {
  return [
    '=== Демонстрация маскирования MAC ===',
    `Исходный MAC: ${mac}`,
    `Замаскированный: ${maskMac(mac)}`,
  ];
}

function run(argv = [], io = {}, osModule = os, data = {}) {
  const options = parseArgs(argv);
  const stdout = io.stdout || process.stdout;

  if (options.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }

  const lines = [];
  if (options.demoMask) {
    lines.push(...renderMaskDemo(options.demoMask));
  } else {
    const network = getNetworkInfo(data.networkInterfaces || osModule.networkInterfaces());
    const user = getUserInfo(data.userInfo || osModule.userInfo(), process.env, osModule.platform());

    if (options.only === 'all' || options.only === 'network') lines.push(...renderNetwork(network));
    if (options.only === 'user') lines.push(...renderUser(user, options.demoUid));
    else if (options.only === 'all') lines.push(...renderUser(user, options.demoUid));
  }

  for (const line of lines) stdout.write(`${line}\n`);
  return 0;
}

module.exports = {
  run,
  parseArgs,
  renderNetwork,
  renderUser,
  renderMaskDemo,
  formatFamily,
  USAGE,
};

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
