'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const task = require('../task4/events-advanced');

function sink() {
  const chunks = [];
  const write = (chunk) => chunks.push(chunk);
  return {
    output: () => chunks.join(''),
    write,
    stdout: { write },
  };
}

test('регистрация плагина логирует newListener и plugin:registered', () => {
  const { log } = task.demoNewListener();
  assert.deepEqual(log, [
    '[ББМО-01-23] [newListener] Добавлен слушатель "log"',
    '[ББМО-01-23] [PLUGIN] Зарегистрирован: LoggerPlugin',
  ]);
});

test('отписка плагина логирует removeListener и plugin:removed', () => {
  const { log } = task.demoRemoveListener();
  assert.deepEqual(log.slice(-2), [
    '[ББМО-01-23] [removeListener] Удалён слушатель "log"',
    '[ББМО-01-23] [PLUGIN] Удалён: LoggerPlugin',
  ]);
});

test('система плагинов регистрирует оба плагина и удаляет один', () => {
  const { log } = task.demoPlugins();
  const text = log.join('\n');
  assert.match(text, /Зарегистрирован: LoggerPlugin/);
  assert.match(text, /Зарегистрирован: AlertPlugin/);
  assert.match(text, /Плагинов активно: 2/);
  assert.match(text, /Плагинов осталось: 1/);
  assert.match(text, /Удалён: LoggerPlugin/);
});

test('повторная регистрация плагина запрещена', () => {
  const manager = new task.PluginManager();
  manager.register(task.DEMO_PLUGINS[0]);
  assert.throws(() => manager.register(task.DEMO_PLUGINS[0]), /уже зарегистрирован/);
});

test('unregister неизвестного плагина возвращает false', () => {
  const manager = new task.PluginManager();
  assert.equal(manager.unregister('Nope'), false);
});

test('register проверяет структуру плагина', () => {
  const manager = new task.PluginManager();
  assert.throws(() => manager.register({ name: 'x' }), /name и handler/);
});

test('утечка слушателей растёт и очищается removeAllListeners', () => {
  const { log } = task.demoLeak();
  assert.equal(log[0], 'Слушателей до: 10');
  assert.equal(log[1], 'Слушателей после добавления 1000: 1010');
  assert.equal(log[3], 'Слушателей после removeAllListeners: 0');
});

test('emit не ждёт асинхронный слушатель', async () => {
  const { log } = await task.demoAsync();
  assert.equal(log[0], '[ББМО-01-23] emit вызван (не ждёт async-слушатель)');
  assert.match(log[1], /emit вернул управление через \d+ms/);
  assert.match(log[2], /setImmediate-слушатель выполнен/);
  assert.match(log[3], /async-слушатель завершён через \d+ms/);
  assert.match(log[4], /все отложенные слушатели завершены/);
});

test('buildDemo собирает все пять разделов', async () => {
  const demo = await task.buildDemo();
  assert.deepEqual(Object.keys(demo), ['new', 'remove', 'plugins', 'leak', 'async']);
});

test('render(all) содержит все разделы', async () => {
  const lines = task.render(await task.buildDemo(), 'all');
  assert.ok(lines.includes('--- Событие newListener ---'));
  assert.ok(lines.includes('--- Событие removeListener ---'));
  assert.ok(lines.includes('--- Система плагинов ---'));
  assert.ok(lines.includes('--- Демонстрация утечки ---'));
  assert.ok(lines.includes('--- Асинхронные слушатели ---'));
});

test('render(leak) показывает только утечку', async () => {
  const lines = task.render(await task.buildDemo(), 'leak');
  assert.ok(lines.includes('--- Демонстрация утечки ---'));
  assert.ok(!lines.includes('--- Система плагинов ---'));
});

test('run печатает раздел и возвращает 0', async () => {
  const io = sink();
  assert.equal(await task.run(['--only', 'new'], io), 0);
  assert.match(io.output(), /newListener/);
  assert.doesNotMatch(io.output(), /Демонстрация утечки/);
});

test('run с ошибкой возвращает 1', async () => {
  const io = sink();
  assert.equal(await task.run(['--only', 'nope'], io), 1);
  assert.match(io.output(), /неизвестный раздел/);
});

test('run с --help возвращает 0 и печатает справку', async () => {
  const io = sink();
  assert.equal(await task.run(['--help'], io), 0);
  assert.match(io.output(), /Использование: node lab19\/task4\/events-advanced\.js/);
});
