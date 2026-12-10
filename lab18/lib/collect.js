'use strict';

/**
 * Лабораторная работа №18.
 * Сбор «слепка» системы. Все функции принимают модуль os (или его данные)
 * параметром, чтобы тесты могли подставлять предсказуемые значения.
 */

const os = require('os');
const {
  GROUP,
  STUDY_GROUP,
  platformMessage,
  formatUptime,
  formatGiB,
  maskMac,
  formatTimestamp,
} = require('./format');

/** Задание 1: базовая информация о платформе. */
function getSystemInfo(osModule = os) {
  return {
    platform: osModule.platform(),
    type: osModule.type(),
    arch: osModule.arch(),
    release: osModule.release(),
    hostname: osModule.hostname(),
    uptimeSeconds: Math.floor(osModule.uptime()),
    uptimeText: formatUptime(osModule.uptime()),
    platformMessage: platformMessage(osModule.platform()),
  };
}

/** Задание 2: процессор. */
function getCpuInfo(cpus = os.cpus()) {
  const list = Array.isArray(cpus) ? cpus : [];
  const frequencies = list.map((cpu) => Number(cpu.speed) || 0);
  const total = frequencies.reduce((sum, value) => sum + value, 0);

  return {
    cores: list.length,
    model: (list[0] && list[0].model ? list[0].model : 'неизвестно').trim(),
    frequencies,
    averageMHz: frequencies.length > 0 ? Math.round(total / frequencies.length) : 0,
  };
}

/** Задание 2: оперативная память. */
function getMemoryInfo(totalBytes = os.totalmem(), freeBytes = os.freemem()) {
  const total = Number(totalBytes) || 0;
  const free = Number(freeBytes) || 0;
  const used = Math.max(0, total - free);
  const usedPercent = total > 0 ? (used / total) * 100 : 0;
  const freePercent = total > 0 ? (free / total) * 100 : 0;

  return {
    totalBytes: total,
    freeBytes: free,
    usedBytes: used,
    totalGiB: formatGiB(total),
    freeGiB: formatGiB(free),
    usedGiB: formatGiB(used),
    usedPercent,
    freePercent,
  };
}

/** Задание 2: средняя загрузка системы (для Windows значения неинформативны). */
function getLoadAverage(platform = os.platform(), loadavg = os.loadavg()) {
  const values = Array.isArray(loadavg) ? loadavg.map((value) => Number(value) || 0) : [0, 0, 0];
  return {
    values,
    available: platform !== 'win32',
    note: platform === 'win32'
      ? 'В Windows значения load average всегда 0.00 — показатель недоступен'
      : 'Средняя загрузка за 1, 5 и 15 минут',
  };
}

/** Задание 3: сетевые интерфейсы. */
function getNetworkInfo(networkInterfaces = os.networkInterfaces()) {
  const interfaces = [];

  for (const [name, addresses] of Object.entries(networkInterfaces || {})) {
    const list = Array.isArray(addresses) ? addresses : [];
    const ipv4 = list.find((item) => item.family === 'IPv4' || item.family === 4);
    const ipv6 = list.find((item) => item.family === 'IPv6' || item.family === 6);
    const withMac = list.find((item) => item.mac && item.mac !== '00:00:00:00:00:00');

    interfaces.push({
      name,
      ipv4: ipv4 ? ipv4.address : null,
      ipv6: ipv6 ? ipv6.address : null,
      mac: withMac ? maskMac(withMac.mac) : '—',
      internal: list.length > 0 && list.every((item) => item.internal),
      addresses: list.map((item) => ({
        address: item.address,
        family: item.family,
        mac: maskMac(item.mac),
        internal: Boolean(item.internal),
      })),
    });
  }

  const primary = interfaces.find((item) => !item.internal && item.ipv4) || null;

  return {
    interfaces,
    count: interfaces.length,
    primary,
  };
}

/** Задание 3: текущий пользователь. */
function getUserInfo(info = os.userInfo(), env = process.env, platform = os.platform()) {
  const uid = Number.isInteger(info.uid) && info.uid >= 0 ? info.uid : null;
  const gid = Number.isInteger(info.gid) && info.gid >= 0 ? info.gid : null;

  return {
    username: info.username || env.USERNAME || env.USER || 'неизвестно',
    uid,
    gid,
    homedir: info.homedir || 'неизвестно',
    shell: env.SHELL || env.ComSpec || 'неизвестно',
    isUnix: platform !== 'win32',
    isRoot: uid === 0,
  };
}

/** Задание 4: единый «слепок» системы с меткой времени и группой. */
function buildSnapshot(options = {}) {
  const {
    osModule = os,
    cpus = os.cpus(),
    totalmem = os.totalmem(),
    freemem = os.freemem(),
    networkInterfaces = os.networkInterfaces(),
    userInfo = os.userInfo(),
    env = process.env,
    date = new Date(),
  } = options;

  const system = getSystemInfo(osModule);
  const cpu = getCpuInfo(cpus);
  const memory = getMemoryInfo(totalmem, freemem);
  const load = getLoadAverage(system.platform, os.loadavg());
  const network = getNetworkInfo(networkInterfaces);
  const user = getUserInfo(userInfo, env, system.platform);

  return {
    timestamp: formatTimestamp(date),
    group: GROUP,
    studyGroup: STUDY_GROUP,
    system,
    cpu,
    memory,
    load,
    network: {
      count: network.count,
      primary: network.primary ? `${network.primary.name} (${network.primary.ipv4})` : 'не найден',
    },
    user: {
      username: user.username,
      homedir: user.homedir,
      isRoot: user.isRoot,
    },
  };
}

module.exports = {
  getSystemInfo,
  getCpuInfo,
  getMemoryInfo,
  getLoadAverage,
  getNetworkInfo,
  getUserInfo,
  buildSnapshot,
};
