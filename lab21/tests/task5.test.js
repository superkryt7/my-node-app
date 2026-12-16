'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  DEFAULT_COUNT,
  validateStudent,
  createStudentSource,
  ValidateTransform,
  EnrichTransform,
  GradeFilterTransform,
  FormatTransform,
  CsvWritable,
  runPipeline,
  runBackpressureDemo,
  runTimeoutDemo,
  runAsyncIterator,
  previewCsv,
} = require('../task5/stream-pipeline');
const { GROUP, OTHER_GROUP } = require('../lib/common');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab21-task5-'));

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function goodStudent(id = 1) {
  return { id, name: 'Иван Иванов', group: GROUP, course: 2, grade: 4.5 };
}

test('DEFAULT_COUNT равен 10000 студентам из методички', () => {
  assert.equal(DEFAULT_COUNT, 10000);
});

test('validateStudent принимает корректную запись', () => {
  assert.equal(validateStudent(goodStudent()), null);
});

test('validateStudent отклоняет некорректные записи', () => {
  assert.match(validateStudent(null), /объектом/);
  assert.match(validateStudent({ ...goodStudent(), id: 0 }), /id/);
  assert.match(validateStudent({ ...goodStudent(), name: '' }), /name/);
  assert.match(validateStudent({ ...goodStudent(), group: 'XXX' }), /группа/);
  assert.match(validateStudent({ ...goodStudent(), course: 9 }), /course/);
  assert.match(validateStudent({ ...goodStudent(), grade: 1 }), /grade/);
});

test('createStudentSource генерирует ровно count записей', async () => {
  const source = createStudentSource({ count: 25, batchSize: 10 });
  const students = [];
  source.on('data', (student) => students.push(student));
  await new Promise((resolve) => source.on('end', resolve));
  assert.equal(students.length, 25);
  assert.equal(source.produced, 25);
  assert.equal(students[0].id, 1);
  assert.equal(students[24].id, 25);
});

test('ValidateTransform пропускает валидные и считает ошибки', async () => {
  const invalid = [];
  const validate = new ValidateTransform({ onInvalid: (student, problem) => invalid.push(problem) });
  const result = [];
  validate.on('data', (student) => result.push(student));
  validate.write(goodStudent(1));
  validate.write({ ...goodStudent(2), name: '' });
  validate.end();
  await new Promise((resolve) => validate.on('end', resolve));
  assert.equal(result.length, 1);
  assert.equal(validate.valid, 1);
  assert.equal(validate.errors, 1);
  assert.equal(invalid.length, 1);
});

test('EnrichTransform добавляет averageGrade', async () => {
  const enrich = new EnrichTransform();
  const result = [];
  enrich.on('data', (student) => result.push(student));
  enrich.write(goodStudent());
  enrich.end();
  await new Promise((resolve) => enrich.on('end', resolve));
  assert.equal(result[0].averageGrade, 4.3);
  assert.equal(enrich.enriched, 1);
});

test('GradeFilterTransform отбрасывает оценки не выше 3', async () => {
  const filter = new GradeFilterTransform();
  const result = [];
  filter.on('data', (student) => result.push(student));
  filter.write({ ...goodStudent(1), grade: 5 });
  filter.write({ ...goodStudent(2), grade: 3 });
  filter.write({ ...goodStudent(3), grade: 2 });
  filter.end();
  await new Promise((resolve) => filter.on('end', resolve));
  assert.equal(result.length, 1);
  assert.equal(filter.kept, 1);
  assert.equal(filter.removed, 2);
});

test('FormatTransform формирует строку CSV', async () => {
  const format = new FormatTransform();
  const rows = [];
  format.on('data', (chunk) => rows.push(chunk.toString()));
  format.write({ id: 1, name: 'Иван, Петров', group: GROUP, course: 2, grade: 4.5, averageGrade: 4.3 });
  format.end();
  await new Promise((resolve) => format.on('end', resolve));
  assert.equal(rows.join(''), `1,"Иван, Петров",${GROUP},2,4.5,4.3\n`);
});

test('CsvWritable пишет заголовок и строки в файл', async () => {
  const file = path.join(tmpDir, 'direct.csv');
  const sink = new CsvWritable({ file, total: 2 });
  sink.write('1,Иван\n');
  sink.write('2,Мария\n');
  sink.end();
  await new Promise((resolve) => sink.on('finish', resolve));
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^id,name,group,course,grade,averageGrade\n/);
  assert.match(text, /1,Иван\n2,Мария\n$/);
  assert.equal(sink.written, 2);
});

test('runPipeline обрабатывает данные и создаёт CSV и журнал ошибок', async () => {
  const csvPath = path.join(tmpDir, 'students.csv');
  const errorLogPath = path.join(tmpDir, 'errors.log');
  const metrics = await runPipeline({ count: 800, dir: tmpDir, csvPath, errorLogPath, silent: true });
  assert.equal(metrics.generated, 800);
  assert.ok(metrics.written > 0);
  assert.ok(metrics.written < 800);
  assert.equal(metrics.errors, 1);
  assert.equal(fs.existsSync(csvPath), true);
  assert.match(previewCsv(csvPath, 1), /^id,name,group,course,grade,averageGrade/);
  const errors = fs.readFileSync(errorLogPath, 'utf8').trim().split('\n');
  assert.equal(errors.length, 1);
});

test('runPipeline фильтрует оценки не выше 3', async () => {
  const csvPath = path.join(tmpDir, 'filtered.csv');
  const metrics = await runPipeline({ count: 300, dir: tmpDir, csvPath, silent: true });
  const rows = fs.readFileSync(csvPath, 'utf8').trim().split('\n').slice(1);
  assert.equal(rows.length, metrics.written);
  for (const row of rows) {
    const grade = Number(row.split(',')[4]);
    assert.ok(grade > 3);
  }
});

test('runBackpressureDemo обрабатывает заданное количество записей', async () => {
  const result = await runBackpressureDemo({ records: 300, highWaterMark: 64, silent: true });
  assert.equal(result.written, 300);
  assert.ok(result.overflows > 0);
});

test('runTimeoutDemo отменяет медленный конвейер', async () => {
  const metrics = await runTimeoutDemo({
    count: 2000,
    dir: tmpDir,
    csvPath: path.join(tmpDir, 'timeout.csv'),
    errorLogPath: path.join(tmpDir, 'timeout.log'),
    timeoutMs: 50,
    delayMs: 5,
    silent: true,
  });
  assert.equal(metrics.aborted, true);
  assert.equal(metrics.closed, true);
});

test('runAsyncIterator обрабатывает столько же записей, сколько конвейер', async () => {
  const pipelineMetrics = await runPipeline({
    count: 400,
    dir: tmpDir,
    csvPath: path.join(tmpDir, 'async-pipeline.csv'),
    errorLogPath: path.join(tmpDir, 'async-pipeline.log'),
    silent: true,
  });
  const asyncMetrics = await runAsyncIterator({ count: 400, silent: true });
  assert.equal(asyncMetrics.written, pipelineMetrics.written);
});
