'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  getSystemInfo,
  getCpuInfo,
  getMemoryInfo,
  getLoadAverage,
  getNetworkInfo,
  getUserInfo,
  buildSnapshot,
} = require('../lib/collect');

const GB = 1024 ** 3;

test('collect: базовая информация берётся из модуля os', () => {
  const fake = {
    platform: () => 'win32',
    type: () => 'Windows_NT',
    arch: () => 'x64',
    release: () => '10.0.19045',
    hostname: () => 'STUDENT-PC',
    uptime: () => 3 * 3600 + 25 * 60 + 12,
  };
  const info = getSystemInfo(fake);
  assert.equal(info.platform, 'win32');
  assert.equal(info.type, 'Windows_NT');
  assert.equal(info.arch, 'x64');
  assert.equal(info.release, '10.0.19045');
  assert.equal(info.hostname, 'STUDENT-PC');
  assert.equal(info.uptimeText, '3 ч 25 мин 12 сек');
  assert.equal(info.platformMessage, 'Вы работаете в Windows');
});

test('collect: процессор, ядра и средняя частота', () => {
  const cpu = getCpuInfo([
    { model: ' Intel(R) Core(TM) i5-8250U ', speed: 1600 },
    { model: 'Intel(R) Core(TM) i5-8250U', speed: 1800 },
    { model: 'Intel(R) Core(TM) i5-8250U', speed: 2000 },
  ]);
  assert.equal(cpu.cores, 3);
  assert.equal(cpu.model, 'Intel(R) Core(TM) i5-8250U');
  assert.deepEqual(cpu.frequencies, [1600, 1800, 2000]);
  assert.equal(cpu.averageMHz, 1800);
});

test('collect: пустой список процессоров не ломает расчёт', () => {
  const cpu = getCpuInfo([]);
  assert.equal(cpu.cores, 0);
  assert.equal(cpu.model, 'неизвестно');
  assert.equal(cpu.averageMHz, 0);
});

test('collect: память, проценты и гигабайты', () => {
  const memory = getMemoryInfo(8 * GB, 2 * GB);
  assert.equal(memory.totalGiB, '8.00');
  assert.equal(memory.freeGiB, '2.00');
  assert.equal(memory.usedGiB, '6.00');
  assert.equal(memory.usedPercent, 75);
  assert.equal(memory.freePercent, 25);
});

test('collect: load average в Windows помечается как недоступный', () => {
  const load = getLoadAverage('win32', [0, 0, 0]);
  assert.equal(load.available, false);
  assert.match(load.note, /недоступен/);
});

test('collect: load average в Linux доступен', () => {
  const load = getLoadAverage('linux', [0.5, 0.4, 0.3]);
  assert.equal(load.available, true);
  assert.deepEqual(load.values, [0.5, 0.4, 0.3]);
});

test('collect: сетевые интерфейсы и основной интерфейс', () => {
  const network = getNetworkInfo({
    Ethernet: [
      { address: '192.168.1.105', family: 'IPv4', mac: 'AA:BB:CC:DD:EE:FF', internal: false },
      { address: 'fe80::1', family: 'IPv6', mac: 'AA:BB:CC:DD:EE:FF', internal: false },
    ],
    'Loopback Pseudo-Interface 1': [
      { address: '127.0.0.1', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true },
    ],
  });

  assert.equal(network.count, 2);
  assert.equal(network.primary.name, 'Ethernet');
  assert.equal(network.primary.ipv4, '192.168.1.105');
  assert.equal(network.interfaces[0].mac, 'AA:BB:CC:**:**:**');
  assert.equal(network.interfaces[1].internal, true);
});

test('collect: MAC-адреса во всех интерфейсах замаскированы', () => {
  const network = getNetworkInfo({
    'Wi-Fi': [{ address: '10.0.0.2', family: 'IPv4', mac: '11:22:33:44:55:66', internal: false }],
  });
  assert.equal(network.interfaces[0].addresses[0].mac, '11:22:33:**:**:**');
});

test('collect: пользователь UNIX и проверка root', () => {
  const user = getUserInfo(
    { username: 'student', uid: 1000, gid: 1000, homedir: '/home/student' },
    { SHELL: '/bin/bash' },
    'linux',
  );
  assert.equal(user.username, 'student');
  assert.equal(user.uid, 1000);
  assert.equal(user.gid, 1000);
  assert.equal(user.shell, '/bin/bash');
  assert.equal(user.isRoot, false);
  assert.equal(user.isUnix, true);
});

test('collect: UID 0 определяется как root', () => {
  const user = getUserInfo(
    { username: 'root', uid: 0, gid: 0, homedir: '/root' },
    { SHELL: '/bin/sh' },
    'linux',
  );
  assert.equal(user.isRoot, true);
});

test('collect: в Windows UID и GID недоступны', () => {
  const user = getUserInfo(
    { username: 'Vlad', uid: -1, gid: -1, homedir: 'C:\\Users\\Vlad' },
    { ComSpec: 'C:\\Windows\\system32\\cmd.exe' },
    'win32',
  );
  assert.equal(user.uid, null);
  assert.equal(user.gid, null);
  assert.equal(user.isUnix, false);
  assert.equal(user.isRoot, false);
  assert.match(user.shell, /cmd\.exe/);
});

test('collect: слепок системы содержит время, группу и все разделы', () => {
  const snapshot = buildSnapshot({
    osModule: {
      platform: () => 'win32',
      type: () => 'Windows_NT',
      arch: () => 'x64',
      release: () => '10.0.19045',
      hostname: () => 'STUDENT-PC',
      uptime: () => 3600,
    },
    cpus: [{ model: 'Test CPU', speed: 2400 }, { model: 'Test CPU', speed: 2400 }],
    totalmem: 16 * GB,
    freemem: 8 * GB,
    networkInterfaces: {
      Ethernet: [{ address: '192.168.1.105', family: 'IPv4', mac: 'AA:BB:CC:DD:EE:FF', internal: false }],
    },
    userInfo: { username: 'student', uid: 1000, gid: 1000, homedir: 'C:\\Users\\student' },
    env: { ComSpec: 'cmd.exe' },
    date: new Date(2026, 11, 9, 20, 0, 0),
  });

  assert.equal(snapshot.timestamp, '2026-12-09 20:00:00');
  assert.equal(snapshot.group, '478');
  assert.equal(snapshot.studyGroup, 'ББМО-01-23');
  assert.equal(snapshot.system.platformMessage, 'Вы работаете в Windows');
  assert.equal(snapshot.cpu.cores, 2);
  assert.equal(snapshot.memory.totalGiB, '16.00');
  assert.equal(snapshot.network.count, 1);
  assert.equal(snapshot.network.primary, 'Ethernet (192.168.1.105)');
  assert.equal(snapshot.user.username, 'student');
  assert.equal(snapshot.user.isRoot, false);
});
