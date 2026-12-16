'use strict';

const { round } = require('../../lib/common');
const {
  validateCreateStudent,
  validateUpdateStudent,
  validateListOptions,
  validateSearchQuery,
  validateObjectId,
} = require('../../lib/validation');
const { NotFoundError } = require('../../lib/errors');
const { STUDENT_COLLECTION } = require('../models/student-model');

function buildFilter(options) {
  const filter = {};
  if (options.group_name !== undefined) filter.group_name = options.group_name;
  if (options.course !== undefined) filter.course = options.course;
  if (options.grade_min !== undefined || options.grade_max !== undefined) {
    filter.grade = {};
    if (options.grade_min !== undefined) filter.grade.$gte = options.grade_min;
    if (options.grade_max !== undefined) filter.grade.$lte = options.grade_max;
  }
  return filter;
}

class StudentDAO {
  constructor({ db, collectionName = STUDENT_COLLECTION }) {
    if (!db) throw new Error('StudentDAO требует db (обёртку MongoDB)');
    this.db = db;
    this.collectionName = collectionName;
  }

  get client() {
    return this.db.client;
  }

  async create(data) {
    const student = validateCreateStudent(data);
    const result = await this.db.insertOne(this.collectionName, student);
    return this.findById(result.insertedId);
  }

  async findById(id) {
    const objectId = validateObjectId(id);
    const row = await this.db.findOne(this.collectionName, { _id: objectId });
    if (!row) throw new NotFoundError('Студент не найден', 'STUDENT_NOT_FOUND');
    return row;
  }

  async findAll(options = {}) {
    const normalized = validateListOptions(options);
    const filter = buildFilter(normalized);
    const [data, total] = await Promise.all([
      this.db.find(this.collectionName, filter, {
        sort: normalized.sort,
        skip: normalized.offset,
        limit: normalized.limit,
      }),
      this.db.countDocuments(this.collectionName, filter),
    ]);
    return { data, total, options: normalized };
  }

  async update(id, changes) {
    const objectId = validateObjectId(id);
    const normalized = validateUpdateStudent(changes);
    const result = await this.db.updateOne(
      this.collectionName,
      { _id: objectId },
      { $set: normalized },
    );
    if (result.matchedCount === 0) {
      throw new NotFoundError('Студент не найден', 'STUDENT_NOT_FOUND');
    }
    return {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      data: await this.findById(objectId),
    };
  }

  async delete(id) {
    const objectId = validateObjectId(id);
    const result = await this.db.deleteOne(this.collectionName, { _id: objectId });
    if (result.deletedCount === 0) {
      throw new NotFoundError('Студент не найден', 'STUDENT_NOT_FOUND');
    }
    return { id: objectId, deleted: true };
  }

  async search(query, options = {}) {
    const value = validateSearchQuery(query);
    const limit = options.limit || 20;
    const filter = { $text: { $search: value } };
    const projection = {
      score: { $meta: 'textScore' },
      name: 1,
      group_name: 1,
      course: 1,
      grade: 1,
      email: 1,
    };
    const [data, found] = await Promise.all([
      this.db.find(this.collectionName, filter, {
        projection,
        sort: { score: { $meta: 'textScore' } },
        limit,
      }),
      this.db.countDocuments(this.collectionName, filter),
    ]);
    return { found, data: data.map((row) => ({ ...row, score: round(row.score, 2) })) };
  }

  async getStats() {
    const [summaryRows, byGroupRows, byCourseRows] = await Promise.all([
      this.db.aggregate(this.collectionName, [
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            averageGrade: { $avg: '$grade' },
            minGrade: { $min: '$grade' },
            maxGrade: { $max: '$grade' },
          },
        },
      ]),
      this.db.aggregate(this.collectionName, [
        { $group: { _id: '$group_name', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      this.db.aggregate(this.collectionName, [
        { $group: { _id: '$course', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);
    const summary = summaryRows[0] || { total: 0, averageGrade: null, minGrade: null, maxGrade: null };
    const byGroup = {};
    for (const row of byGroupRows) byGroup[row._id] = row.count;
    const byCourse = {};
    for (const row of byCourseRows) byCourse[String(row._id)] = row.count;
    return {
      total: summary.total,
      averageGrade: summary.averageGrade === null ? null : round(summary.averageGrade, 2),
      minGrade: summary.minGrade === null ? null : round(summary.minGrade, 2),
      maxGrade: summary.maxGrade === null ? null : round(summary.maxGrade, 2),
      byGroup,
      byCourse,
    };
  }

  async batchCreate(items, { session } = {}) {
    const documents = items.map((item) => validateCreateStudent(item));
    if (documents.length === 0) return { insertedCount: 0, insertedIds: {} };
    const result = await this.db.insertMany(this.collectionName, documents, { session });
    return { insertedCount: result.insertedCount, insertedIds: result.insertedIds };
  }

  async count(filter = {}) {
    return this.db.countDocuments(this.collectionName, filter);
  }

  async drop() {
    await this.db.collection(this.collectionName).drop().catch((error) => {
      if (error.codeName !== 'NamespaceNotFound') throw error;
    });
  }
}

module.exports = { StudentDAO, buildFilter };
