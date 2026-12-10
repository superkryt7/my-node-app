'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const common = require('../lib/common');

test('GROUP содержит учебную группу из методички', () => {
  assert.equal(common.GROUP, 'ББМО-01-23');
  assert.equal(common.GROUP_NUMBER, '478');
});

test('timestamp возвращает дату в формате YYYY-MM-DD HH:MM:SS', () => {
  const value = common.timestamp(new Date(2026, 11, 9, 7, 5, 3));
  assert.equal(value, '2026-12-09 07:05:03');
});

test('plural выбирает правильную форму слова', () => {
  assert.equal(common.plural(1, 'вызов', 'вызова', 'вызовов'), 'вызов');
  assert.equal(common.plural(2, 'вызов', 'вызова', 'вызовов'), 'вызова');
  assert.equal(common.plural(4, 'вызов', 'вызова', 'вызовов'), 'вызова');
  assert.equal(common.plural(5, 'вызов', 'вызова', 'вызовов'), 'вызовов');
  assert.equal(common.plural(11, 'вызов', 'вызова', 'вызовов'), 'вызовов');
  assert.equal(common.plural(21, 'вызов', 'вызова', 'вызовов'), 'вызов');
});

test('formatArgs сериализует аргументы события', () => {
  assert.equal(common.formatArgs(['Иван']), '["Иван"]');
  assert.equal(common.formatArgs(['a', 2]), '["a",2]');
  assert.equal(common.formatArgs([]), '[]');
});

test('listenerName возвращает имя или пометку об анонимности', () => {
  function named() {}
  assert.equal(common.listenerName(named), 'named');
  assert.equal(common.listenerName(() => {}), 'анонимный');
  assert.equal(common.listenerName(undefined), 'анонимный');
});

test('section оформляет заголовок', () => {
  assert.equal(common.section('Тест'), '=== Тест ===');
});
