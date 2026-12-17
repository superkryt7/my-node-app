'use strict';

const { ObjectId } = require('mongodb');
const { logger } = require('../utils/logger');

const PUBLIC_PROJECTION = { passwordHash: 0, refreshTokens: 0 };
const SEARCH_PROJECTION = {
  name: 1,
  email: 1,
  group_name: 1,
  age: 1,
  course: 1,
  role: 1,
  created_at: 1,
  updated_at: 1,
  score: { $meta: 'textScore' },
};

function toObjectId(value) {
  if (value instanceof ObjectId) return value;
  if (typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value) && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }
  return null;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function activeFilter(filter = {}) {
  return { deleted_at: null, ...filter };
}

class User {
  static collection = null;

  static setCollection(collection) {
    User.collection = collection;
  }

  static getCollection() {
    if (!User.collection) throw new Error('Коллекция users не настроена');
    return User.collection;
  }

  static async ensureIndexes() {
    const collection = User.getCollection();
    await collection.createIndex({ email: 1 }, { unique: true, name: 'email_1' });
    await collection.createIndex(
      { name: 'text', email: 'text' },
      {
        name: 'name_text_email_text',
        weights: { name: 3, email: 1 },
        default_language: 'none',
      },
    );
    await collection.createIndex({ group_name: 1 }, { name: 'group_name_1' });
    await collection.createIndex({ course: 1 }, { name: 'course_1' });
    await collection.createIndex({ created_at: -1 }, { name: 'created_at_-1' });
    logger.info('[MODEL] Индексы коллекции users проверены');
    return ['email_1', 'name_text_email_text', 'group_name_1', 'course_1', 'created_at_-1'];
  }

  static async findAll(options = {}) {
    const {
      filter = {},
      sort = { name: 1, _id: 1 },
      skip = 0,
      limit = 10,
      projection = PUBLIC_PROJECTION,
    } = options;
    logger.info('[MODEL] find users', { skip, limit });
    return User.getCollection()
      .find(activeFilter(filter), { projection })
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .toArray();
  }

  static async count(filter = {}) {
    return User.getCollection().countDocuments(activeFilter(filter));
  }

  static async findById(id) {
    const objectId = toObjectId(id);
    if (!objectId) {
      logger.info('[MODEL] findById: некорректный ObjectId', { id: String(id) });
      return null;
    }
    logger.info('[MODEL] findById users', { id: String(objectId) });
    return User.getCollection().findOne({ _id: objectId, deleted_at: null }, { projection: PUBLIC_PROJECTION });
  }

  static async findByEmail(email, options = {}) {
    const normalized = normalizeEmail(email);
    logger.info('[MODEL] findByEmail users', { email: normalized });
    const query = { email: normalized };
    if (!options.includeDeleted) query.deleted_at = null;
    const projection = options.withSecrets ? {} : { projection: PUBLIC_PROJECTION };
    return User.getCollection().findOne(query, projection);
  }

  static async create(data) {
    const now = new Date();
    const document = {
      name: String(data.name).trim(),
      email: normalizeEmail(data.email),
      group_name: data.group_name,
      role: data.role || 'user',
      passwordHash: data.passwordHash || null,
      refreshTokens: [],
      created_at: data.created_at || now,
      updated_at: now,
      deleted_at: null,
    };
    if (data.age !== undefined && data.age !== null) document.age = data.age;
    if (data.course !== undefined && data.course !== null) document.course = data.course;
    logger.info('[MODEL] insertOne users', { email: document.email });
    const result = await User.getCollection().insertOne(document);
    return { _id: result.insertedId, ...document };
  }

  static async update(id, data) {
    const objectId = toObjectId(id);
    if (!objectId) return null;
    const allowed = ['name', 'email', 'group_name', 'age', 'course', 'role', 'passwordHash', 'avatar'];
    const update = { updated_at: new Date() };
    for (const field of allowed) {
      if (data[field] !== undefined) {
        update[field] = field === 'email' ? normalizeEmail(data[field]) : data[field];
      }
    }
    logger.info('[MODEL] updateOne users', { id: String(objectId), fields: Object.keys(update) });
    const result = await User.getCollection().findOneAndUpdate(
      { _id: objectId, deleted_at: null },
      { $set: update },
      { returnDocument: 'after' },
    );
    return result && result.value !== undefined ? result.value : result;
  }

  static async delete(id, options = {}) {
    const objectId = toObjectId(id);
    if (!objectId) return null;
    const now = new Date();
    logger.info('[MODEL] deleteOne users (soft delete)', { id: String(objectId) });
    const result = await User.getCollection().findOneAndUpdate(
      { _id: objectId, deleted_at: null },
      { $set: { deleted_at: now, deleted_by: options.deletedBy || null, updated_at: now } },
      { returnDocument: 'after' },
    );
    return result && result.value !== undefined ? result.value : result;
  }

  static async hardDelete(id) {
    const objectId = toObjectId(id);
    if (!objectId) return null;
    return User.getCollection().deleteOne({ _id: objectId });
  }

  static async clear() {
    return User.getCollection().deleteMany({});
  }

  static async search(text, options = {}) {
    const limit = options.limit || 50;
    logger.info('[MODEL] search users (text index)', { text, limit });
    return User.getCollection()
      .find(
        { $text: { $search: text }, deleted_at: null },
        { projection: SEARCH_PROJECTION },
      )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .toArray();
  }

  static async getStats() {
    logger.info('[MODEL] aggregate users stats');
    const rows = await User.getCollection()
      .aggregate([
        { $match: { deleted_at: null } },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  averageAge: { $avg: '$age' },
                },
              },
            ],
            byGroup: [
              { $match: { group_name: { $ne: null } } },
              { $group: { _id: '$group_name', count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
            byCourse: [
              { $match: { course: { $ne: null } } },
              { $group: { _id: '$course', count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ])
      .toArray();
    const facet = rows[0] || { summary: [], byGroup: [], byCourse: [] };
    const summary = facet.summary[0] || { total: 0, averageAge: 0 };
    const byGroup = {};
    for (const item of facet.byGroup) byGroup[item._id] = item.count;
    const byCourse = {};
    for (const item of facet.byCourse) byCourse[String(item._id)] = item.count;
    return {
      total: summary.total,
      averageAge: Math.round((summary.averageAge || 0) * 100) / 100,
      byGroup,
      byCourse,
    };
  }

  static async addRefreshToken(userId, tokenRecord) {
    const objectId = toObjectId(userId);
    if (!objectId) return null;
    return User.getCollection().updateOne(
      { _id: objectId },
      {
        $push: {
          refreshTokens: {
            $each: [tokenRecord],
            $slice: -10,
          },
        },
      },
    );
  }

  static async hasRefreshToken(userId, jti) {
    const objectId = toObjectId(userId);
    if (!objectId) return false;
    const found = await User.getCollection().findOne(
      { _id: objectId, deleted_at: null, 'refreshTokens.jti': jti },
      { projection: { _id: 1 } },
    );
    return Boolean(found);
  }

  static async removeRefreshToken(userId, jti) {
    const objectId = toObjectId(userId);
    if (!objectId) return null;
    return User.getCollection().updateOne(
      { _id: objectId },
      { $pull: { refreshTokens: { jti } } },
    );
  }

  static async removeAllRefreshTokens(userId) {
    const objectId = toObjectId(userId);
    if (!objectId) return null;
    return User.getCollection().updateOne({ _id: objectId }, { $set: { refreshTokens: [] } });
  }

  static async updateRole(id, role) {
    return User.update(id, { role });
  }
}

User.toObjectId = toObjectId;
User.normalizeEmail = normalizeEmail;

module.exports = User;
