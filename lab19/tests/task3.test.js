'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const task = require('../task3/events-class');

function sink() {
  const chunks = [];
  const write = (chunk) => chunks.push(chunk);
  return {
    output: () => chunks.join(''),
    write,
    stdout: { write },
  };
}

test('executeDemoQuery определяет результат по типу запроса', () => {
  assert.equal(task.executeDemoQuery('SELECT * FROM students'), '50 записей');
  assert.equal(task.executeDemoQuery('insert into students'), '1 запись добавлена');
  assert.equal(task.executeDemoQuery('UPDATE students SET name = 1'), '1 запись обновлена');
  assert.equal(task.executeDemoQuery('DELETE FROM students'), '1 запись удалена');
  assert.equal(task.executeDemoQuery('PRAGMA table_info'), '0 записей');
});

test('describeClass перечисляет методы и события', () => {
  const lines = task.describeClass();
  assert.ok(lines.includes('Класс: DatabaseConnection'));
  assert.ok(lines.includes('Наследуется от: EventEmitter'));
  assert.ok(lines.some((line) => line.includes('query(sql)')));
  assert.ok(lines.some((line) => line.includes('connect, query, close, error')));
  assert.ok(lines.some((line) => line.includes('Экземпляр является EventEmitter: true')));
});

test('runScenario проходит connect → query → close', () => {
  const { log } = task.runScenario();
  assert.equal(log[0], '[EVENT] Подключение к БД students...');
  assert.equal(log[1], '[EVENT] Соединение установлено');
  assert.match(log[2], /Выполнение запроса: SELECT/);
  assert.equal(log[3], '[EVENT] Результат: 50 записей');
  assert.match(log[4], /Выполнение запроса: INSERT/);
  assert.equal(log[5], '[EVENT] Результат: 1 запись добавлена');
  assert.equal(log[6], '[EVENT] Закрытие соединения');
  assert.match(log[7], /Соединение закрыто, выполнено запросов: 2/);
});

test('query без connect выбрасывает исключение', () => {
  const connection = new task.DatabaseConnection();
  assert.throws(() => connection.query('SELECT 1'), /Нет соединения/);
});

test('close сбрасывает признак подключения', () => {
  const connection = new task.DatabaseConnection();
  connection.connect();
  assert.equal(connection.connected, true);
  connection.close();
  assert.equal(connection.connected, false);
});

test('demoError обрабатывает ошибку при подключённом слушателе', () => {
  const { log } = task.demoError();
  assert.equal(log[0], 'Слушатель error подключён: emit("error") не выбросит исключение');
  assert.equal(log[1], '[EVENT] Ошибка: Connection timeout');
  assert.match(log[2], /Слушателей на "error": 1/);
});

test('error без слушателя выбрасывает исключение', () => {
  const connection = new task.DatabaseConnection();
  assert.throws(() => connection.error('Connection timeout'), (error) => {
    assert.equal(error.message, 'Connection timeout');
    return true;
  });
});

test('crashWithoutListener пишет шаги и падает', () => {
  const io = sink();
  assert.throws(() => task.crashWithoutListener(io), /Connection timeout/);
  assert.match(io.output(), /Создано соединение без подписки на "error"/);
});

test('render(all) содержит класс, сценарий и ошибку', () => {
  const demo = { scenario: task.runScenario(), error: task.demoError() };
  const lines = task.render(demo, 'all');
  assert.ok(lines.includes('--- Класс ---'));
  assert.ok(lines.includes('--- connect / query / close ---'));
  assert.ok(lines.includes('--- Демонстрация ошибки ---'));
});

test('render(run) не показывает описание класса', () => {
  const demo = { scenario: task.runScenario(), error: task.demoError() };
  const lines = task.render(demo, 'run');
  assert.ok(!lines.includes('--- Класс ---'));
  assert.ok(lines.includes('--- connect / query / close ---'));
});

test('parseArgs разбирает --only и --crash', () => {
  assert.equal(task.parseArgs(['--only', 'error']).section, 'error');
  assert.equal(task.parseArgs(['--crash']).crash, true);
  assert.match(task.parseArgs(['--only', 'x']).error, /неизвестный раздел/);
});

test('run печатает сценарий и возвращает 0', () => {
  const io = sink();
  assert.equal(task.run(['--only', 'run'], io), 0);
  assert.match(io.output(), /Соединение установлено/);
  assert.doesNotMatch(io.output(), /--- Класс ---/);
});

test('run --crash выбрасывает исключение', () => {
  const io = sink();
  assert.throws(() => task.run(['--crash'], io), /Connection timeout/);
  assert.match(io.output(), /Падение без слушателя error/);
});
