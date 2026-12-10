#! /usr/bin/env node
'use strict';

/**
 * Лабораторная работа №19, задание 4 (сложный уровень).
 * Специальные события newListener и removeListener, система плагинов,
 * утечка слушателей и асинхронные слушатели.
 *
 * Запуск:
 *   node lab19/task4/events-advanced.js
 *   node lab19/task4/events-advanced.js --only new|remove|plugins|leak|async
 */

const { EventEmitter } = require('events');
const { GROUP, section } = require('../lib/common');

const USAGE = `Использование: node lab19/task4/events-advanced.js [--only all|new|remove|plugins|leak|async]

  new     — событие newListener
  remove  — событие removeListener
  plugins — система плагинов
  leak    — рост числа слушателей
  async   — асинхронные слушатели`;

const SECTIONS = ['all', 'new', 'remove', 'plugins', 'leak', 'async'];

const PREFIX = `[${GROUP}]`;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const options = { section: 'all', help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--only') {
      const value = argv[i + 1] || '';
      if (!SECTIONS.includes(value)) {
        return { ...options, error: `неизвестный раздел: ${value}` };
      }
      options.section = value;
      i += 1;
    } else {
      return { ...options, error: `неизвестный аргумент: ${arg}` };
    }
  }

  return options;
}

const DEMO_PLUGINS = [
  { name: 'LoggerPlugin', event: 'log', handler: (message) => message },
  { name: 'AlertPlugin', event: 'alert', handler: (message) => message },
];

/**
 * Менеджер плагинов: при подписке и отписке срабатывают встроенные события
 * newListener и removeListener, поэтому все действия попадают в журнал.
 */
class PluginManager extends EventEmitter {
  constructor(group = GROUP) {
    super();
    this.group = group;
    this.plugins = new Map();
    this.log = [];

    // Внутренние слушатели подключаются до логгера newListener,
    // иначе они логировали бы сами себя.
    this.on('removeListener', (event) => {
      this.log.push(`${PREFIX} [removeListener] Удалён слушатель "${event}"`);
    });
    this.on('plugin:registered', (plugin) => {
      this.log.push(`${PREFIX} [PLUGIN] Зарегистрирован: ${plugin.name}`);
    });
    this.on('plugin:removed', (plugin) => {
      this.log.push(`${PREFIX} [PLUGIN] Удалён: ${plugin.name}`);
    });
    this.on('newListener', (event) => {
      this.log.push(`${PREFIX} [newListener] Добавлен слушатель "${event}"`);
    });
  }

  register(plugin) {
    if (!plugin || typeof plugin.name !== 'string' || typeof plugin.handler !== 'function') {
      throw new TypeError('плагин должен содержать name и handler');
    }
    if (this.plugins.has(plugin.name)) {
      throw new Error(`плагин уже зарегистрирован: ${plugin.name}`);
    }

    this.plugins.set(plugin.name, plugin);
    this.on(plugin.event, plugin.handler); // здесь сработает newListener
    this.emit('plugin:registered', plugin);
    return this;
  }

  unregister(name) {
    const plugin = this.plugins.get(name);
    if (!plugin) return false;

    this.removeListener(plugin.event, plugin.handler); // здесь сработает removeListener
    this.plugins.delete(name);
    this.emit('plugin:removed', plugin);
    return true;
  }
}

function demoNewListener() {
  const manager = new PluginManager();
  manager.register(DEMO_PLUGINS[0]);
  return { log: manager.log.slice(), manager };
}

function demoRemoveListener() {
  const manager = new PluginManager();
  manager.register(DEMO_PLUGINS[0]);
  manager.unregister('LoggerPlugin');
  return { log: manager.log.slice(), manager };
}

function demoPlugins() {
  const manager = new PluginManager();
  const log = [];

  for (const plugin of DEMO_PLUGINS) manager.register(plugin);
  log.push(...manager.log);

  log.push(`${PREFIX} Плагинов активно: ${manager.plugins.size}`);
  log.push(`${PREFIX} Вызовем событие "log": ${manager.listenerCount('log')} слушатель`);
  manager.emit('log', 'сообщение для LoggerPlugin');
  log.push(`${PREFIX} Вызовем событие "alert": ${manager.listenerCount('alert')} слушатель`);
  manager.emit('alert', 'сообщение для AlertPlugin');

  manager.unregister('LoggerPlugin');
  log.push(...manager.log.slice(-2));
  log.push(`${PREFIX} Плагинов осталось: ${manager.plugins.size}`);

  return { log };
}

function demoLeak() {
  const emitter = new EventEmitter();
  const log = [];
  const noop = () => {};

  // По умолчанию Node.js предупреждает после 10 слушателей —
  // лимит поднят, чтобы показать рост без служебного предупреждения.
  emitter.setMaxListeners(2000);

  for (let i = 0; i < 10; i += 1) emitter.on('leak', noop);
  log.push(`Слушателей до: ${emitter.listenerCount('leak')}`);

  for (let i = 0; i < 1000; i += 1) emitter.on('leak', noop);
  log.push(`Слушателей после добавления 1000: ${emitter.listenerCount('leak')}`);
  log.push(`Лимит слушателей: ${emitter.getMaxListeners()}`);

  emitter.removeAllListeners('leak');
  log.push(`Слушателей после removeAllListeners: ${emitter.listenerCount('leak')}`);

  return { log };
}

async function demoAsync() {
  const emitter = new EventEmitter();
  const log = [];
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;

  emitter.on('async', async () => {
    await delay(100);
    log.push(`${PREFIX} async-слушатель завершён через ${elapsed()}ms`);
  });
  emitter.on('async', () => {
    setImmediate(() => {
      log.push(`${PREFIX} setImmediate-слушатель выполнен через ${elapsed()}ms`);
    });
  });

  log.push(`${PREFIX} emit вызван (не ждёт async-слушатель)`);
  emitter.emit('async');
  log.push(`${PREFIX} emit вернул управление через ${elapsed()}ms`);

  await delay(250);
  log.push(`${PREFIX} все отложенные слушатели завершены`);
  return { log };
}

/** Прогоняет все демонстрации; асинхронная из-за задания с delay. */
async function buildDemo() {
  return {
    new: demoNewListener(),
    remove: demoRemoveListener(),
    plugins: demoPlugins(),
    leak: demoLeak(),
    async: await demoAsync(),
  };
}

function render(demo, sectionName = 'all') {
  const lines = [section(`newListener, removeListener и плагины (группа ${GROUP})`)];

  if (sectionName === 'all' || sectionName === 'new') {
    lines.push('--- Событие newListener ---', ...demo.new.log);
  }
  if (sectionName === 'all' || sectionName === 'remove') {
    lines.push('--- Событие removeListener ---', ...demo.remove.log);
  }
  if (sectionName === 'all' || sectionName === 'plugins') {
    lines.push('--- Система плагинов ---', ...demo.plugins.log);
  }
  if (sectionName === 'all' || sectionName === 'leak') {
    lines.push('--- Демонстрация утечки ---', ...demo.leak.log);
  }
  if (sectionName === 'all' || sectionName === 'async') {
    lines.push('--- Асинхронные слушатели ---', ...demo.async.log);
  }

  return lines;
}

async function run(argv = [], io = {}) {
  const options = parseArgs(argv);
  const stdout = io.stdout || process.stdout;

  if (options.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (options.error) {
    stdout.write(`Ошибка: ${options.error}\n\n${USAGE}\n`);
    return 1;
  }

  const demo = await buildDemo();
  for (const line of render(demo, options.section)) {
    stdout.write(`${line}\n`);
  }
  return 0;
}

module.exports = {
  run,
  render,
  buildDemo,
  demoNewListener,
  demoRemoveListener,
  demoPlugins,
  demoLeak,
  demoAsync,
  parseArgs,
  PluginManager,
  DEMO_PLUGINS,
  USAGE,
};

if (require.main === module) {
  run(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
