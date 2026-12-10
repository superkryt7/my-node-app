'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  UpperCaseTransform,
  JsonParserTransform,
  FilterTransform,
  ObjectWritable,
  formatObject,
  transformString,
  runUpperCase,
  runObjectMode,
  runAsyncIterator,
  runTransformChain,
} = require('../task4/stream-transform');
const { GROUP, OTHER_GROUP } = require('../lib/common');

test('UpperCaseTransform добавляет префикс и верхний регистр', async () => {
  const output = await transformString(new UpperCaseTransform(), 'группа ббмо-01-23');
  assert.equal(output, `[${GROUP}] ГРУППА ББМО-01-23`);
});

test('UpperCaseTransform поддерживает пустой префикс', async () => {
  const output = await transformString(new UpperCaseTransform({ prefix: '' }), 'тест');
  assert.equal(output, ' ТЕСТ');
});

test('JsonParserTransform разбирает JSON-строки', async () => {
  const parser = new JsonParserTransform();
  const objects = [];
  parser.on('data', (object) => objects.push(object));
  parser.write('{"id":1,"name":"Иван"}');
  parser.end();
  await new Promise((resolve) => parser.on('end', resolve));
  assert.deepEqual(objects, [{ id: 1, name: 'Иван' }]);
  assert.equal(parser.parsed, 1);
  assert.equal(parser.failed, 0);
});

test('JsonParserTransform сообщает об ошибке разбора', async () => {
  const parser = new JsonParserTransform();
  const [error] = await new Promise((resolve) => {
    parser.on('error', (err) => resolve([err]));
    parser.end('{не json}');
  });
  assert.ok(error instanceof Error);
  assert.equal(parser.failed, 1);
});

test('FilterTransform оставляет только подходящие объекты', async () => {
  const filter = new FilterTransform((student) => student.group === GROUP);
  const objects = [];
  filter.on('data', (object) => objects.push(object));
  filter.write({ id: 1, group: GROUP });
  filter.write({ id: 2, group: OTHER_GROUP });
  filter.write({ id: 3, group: GROUP });
  filter.end();
  await new Promise((resolve) => filter.on('end', resolve));
  assert.equal(objects.length, 2);
  assert.equal(filter.kept, 2);
  assert.equal(filter.removed, 1);
});

test('ObjectWritable собирает объекты объектного режима', async () => {
  const sink = new ObjectWritable();
  sink.write({ id: 1 });
  sink.write({ id: 2 });
  sink.end();
  await new Promise((resolve) => sink.on('finish', resolve));
  assert.deepEqual(sink.objects, [{ id: 1 }, { id: 2 }]);
});

test('formatObject формирует читаемое представление', () => {
  assert.equal(
    formatObject({ id: 1, name: 'Иван', group: GROUP }),
    `{ id: 1, name: "Иван", group: "${GROUP}" }`,
  );
});

test('runUpperCase обрабатывает два примера', async () => {
  const result = await runUpperCase(() => {});
  assert.equal(result.length, 2);
  assert.match(result[0].output, /ГРУППА ББМО-01-23/);
});

test('runObjectMode фильтрует объекты по группе', async () => {
  const objects = await runObjectMode(() => {});
  assert.equal(objects.length, 2);
  assert.ok(objects.every((object) => object.group === GROUP));
});

test('runAsyncIterator читает три чанка через for await', async () => {
  const chunks = await runAsyncIterator(() => {});
  assert.deepEqual(chunks, ['Данные 1', 'Данные 2', 'Данные 3']);
});

test('runTransformChain считает обработанные и отфильтрованные записи', async () => {
  const result = await runTransformChain(() => {});
  assert.equal(result.total, 10);
  assert.equal(result.kept + result.removed, 10);
  assert.ok(result.kept > 0);
  assert.ok(result.removed > 0);
});
