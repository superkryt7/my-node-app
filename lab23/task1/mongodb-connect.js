'use strict';

const { MongoClient } = require('mongodb');
const { getMongoConfig, getClientOptions } = require('../lib/config');
const { connect, getServerInfo, ping } = require('../lib/mongo');
const { describeMongoError } = require('../lib/errors');
const { sleep } = require('../lib/common');

async function runConnectionDemo(options = {}) {
  const { log = console.log, overrides = {} } = options;
  log('=== Подключение к MongoDB ===');
  const { client, config } = await connect(overrides);
  try {
    const info = await getServerInfo(client, config.database);
    log('✔ Подключение установлено');
    log(`Версия MongoDB: ${info.version}`);
    log(`База данных: ${info.database}`);
    log(`Пользователь: ${config.user || '—'}`);
    log(`Реплика-сет: ${info.setName || 'нет'}`);
    log('=== Информация о сервере ===');
    log('Список БД:');
    for (const name of info.databases) log(`- ${name}`);
    log(`Коллекции в ${info.database}:`);
    if (info.collections.length === 0) {
      log('(пусто — БД создана лениво)');
    } else {
      for (const name of info.collections) log(`- ${name}`);
    }
    log('=== Одиночное соединение и MongoClient ===');
    log(`client.connect() открывает пул (maxPoolSize=${info.maxPoolSize})`);
    log(`client.db('${info.database}') — легковесная операция без нового соединения`);
    log(`db.command({ ping: 1 }) = ${(await ping(client)).ok}`);
    return info;
  } finally {
    await client.close();
    log('✖ Соединение закрыто');
  }
}

async function runInfoDemo(options = {}) {
  const { log = console.log, overrides = {} } = options;
  const { client, config } = await connect(overrides);
  try {
    const info = await getServerInfo(client, config.database);
    log('=== Информация о сервере ===');
    log(`Версия MongoDB: ${info.version}`);
    log(`База данных: ${info.database}`);
    log(`Реплика-сет: ${info.setName || 'нет'}`);
    log(`Primary: ${info.primary || '—'}`);
    log(`Пул соединений: maxPoolSize=${info.maxPoolSize}`);
    log('Список БД:');
    for (const name of info.databases) log(`- ${name}`);
    log(`Коллекции в ${info.database}:`);
    if (info.collections.length === 0) {
      log('(пусто — БД создана лениво)');
    } else {
      for (const name of info.collections) log(`- ${name}`);
    }
    return info;
  } finally {
    await client.close();
  }
}

async function runHeartbeatDemo(options = {}) {
  const {
    log = console.log,
    durationMs = 6000,
    overrides = {},
  } = options;
  const config = getMongoConfig({
    heartbeatFrequencyMS: 2000,
    serverSelectionTimeoutMS: 5000,
    ...overrides,
  });
  const client = new MongoClient(config.uri, getClientOptions(config));
  let succeeded = 0;
  let failed = 0;
  let lastError = null;

  client.on('serverHeartbeatSucceeded', (event) => {
    succeeded += 1;
    const at = new Date(event?.reply?.hello?.localTime || Date.now()).toISOString();
    log(`[HEARTBEAT] Успешно: ${at}`);
  });
  client.on('serverHeartbeatFailed', (event) => {
    failed += 1;
    lastError = event?.failure?.message || 'ошибка heartbeat';
    log(`[HEARTBEAT] Ошибка: ${lastError}`);
  });

  log('=== Heartbeat ===');
  await client.connect();
  await ping(client);
  await sleep(durationMs);
  if (succeeded > 0) {
    log(`✔ Соединение стабильно (успешных heartbeat: ${succeeded}, ошибок: ${failed})`);
  } else {
    log(`✖ Нет успешных heartbeat (ошибок: ${failed})`);
  }
  await client.close();
  log('✖ Соединение закрыто');
  return { succeeded, failed, lastError };
}

async function runErrorDemo(options = {}) {
  const { log = console.log } = options;
  log('=== Ошибка подключения: неверный пароль ===');
  let authResult = null;
  try {
    const { client } = await connect({
      password: 'wrong-password',
      serverSelectionTimeoutMS: 3000,
    });
    await client.close();
    log('Неожиданно: удалось подключиться с неверным паролем');
  } catch (error) {
    authResult = {
      name: error.name,
      code: error.code || null,
      message: describeMongoError(error, getMongoConfig({ password: 'wrong-password' })),
    };
    log(authResult.message);
    log(`Тип ошибки: ${authResult.name}, код: ${authResult.code || '—'}`);
  }

  log('=== Ошибка подключения: сервер недоступен ===');
  let networkResult = null;
  try {
    const { client } = await connect({
      port: 27099,
      serverSelectionTimeoutMS: 3000,
    });
    await client.close();
    log('Неожиданно: удалось подключиться к несуществующему порту');
  } catch (error) {
    networkResult = {
      name: error.name,
      code: error.code || null,
      message: describeMongoError(error, getMongoConfig({ port: 27099 })),
    };
    log(networkResult.message);
    log(`Тип ошибки: ${networkResult.name}, код: ${networkResult.code || '—'}`);
  }

  log('=== Ошибка подключения: некорректный URI ===');
  let invalidUriResult = null;
  try {
    const { client } = await connect({ uri: 'not-a-mongodb-uri' });
    await client.close();
    log('Неожиданно: удалось подключиться с некорректным URI');
  } catch (error) {
    invalidUriResult = {
      name: error.name,
      code: error.code || null,
      message: describeMongoError(error),
    };
    log(invalidUriResult.message);
    log(`Тип ошибки: ${invalidUriResult.name}, код: ${invalidUriResult.code || '—'}`);
  }

  return { auth: authResult, network: networkResult, invalidUri: invalidUriResult };
}

function parseSection(argv) {
  const raw = argv.find((arg) => arg.startsWith('--section='));
  if (raw) return raw.split('=')[1];
  const index = argv.indexOf('--section');
  if (index >= 0 && argv[index + 1]) return argv[index + 1];
  return 'all';
}

async function runSection(section, log = console.log) {
  switch (section) {
    case 'connect':
      return runConnectionDemo({ log });
    case 'info':
      return runInfoDemo({ log });
    case 'heartbeat':
      return runHeartbeatDemo({ log });
    case 'error':
      return runErrorDemo({ log });
    case 'all': {
      const results = {};
      results.connect = await runConnectionDemo({ log });
      results.heartbeat = await runHeartbeatDemo({ log });
      results.error = await runErrorDemo({ log });
      return results;
    }
    default:
      throw new Error(`Неизвестная секция: ${section}`);
  }
}

async function main() {
  const section = parseSection(process.argv.slice(2));
  await runSection(section);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(describeMongoError(error, getMongoConfig()));
    process.exitCode = 1;
  });
}

module.exports = {
  runConnectionDemo,
  runInfoDemo,
  runHeartbeatDemo,
  runErrorDemo,
  parseSection,
  runSection,
  main,
};
