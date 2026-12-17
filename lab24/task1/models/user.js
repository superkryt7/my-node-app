'use strict';

const { ObjectId } = require('mongodb');

const ALLOWED_GROUPS = ['478', '479', '480', '481', '482'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createError(message, status, details) {
  const error = new Error(message);
  error.status = status;
  if (details) error.details = details;
  return error;
}

class ValidationError extends Error {
  constructor(details) {
    super('Validation failed');
    this.name = 'ValidationError';
    this.status = 400;
    this.details = details;
  }
}

class ConflictError extends Error {
  constructor(message = 'Email already exists') {
    super(message);
    this.name = 'ConflictError';
    this.status = 409;
  }
}

class NotFoundError extends Error {
  constructor(message = 'User not found') {
    super(message);
    this.name = 'NotFoundError';
    this.status = 404;
  }
}

function toObjectId(value) {
  if (value instanceof ObjectId) return value;
  if (typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value) && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }
  return null;
}

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

function validateFields(data, partial) {
  const errors = [];
  const out = {};
  const body = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const has = (field) => Object.prototype.hasOwnProperty.call(body, field);

  if (!partial || has('name')) {
    const name = body.name;
    if (name === undefined || name === null || (typeof name === 'string' && name.trim() === '')) {
      errors.push({ field: 'name', message: 'обязательное поле' });
    } else if (typeof name !== 'string') {
      errors.push({ field: 'name', message: 'должно быть строкой' });
    } else if (name.trim().length < 2) {
      errors.push({ field: 'name', message: 'минимум 2 символа' });
    } else if (name.trim().length > 100) {
      errors.push({ field: 'name', message: 'максимум 100 символов' });
    } else {
      out.name = name.trim();
    }
  }

  if (!partial || has('email')) {
    const email = body.email;
    if (email === undefined || email === null || (typeof email === 'string' && email.trim() === '')) {
      errors.push({ field: 'email', message: 'обязательное поле' });
    } else if (typeof email !== 'string') {
      errors.push({ field: 'email', message: 'неверный формат' });
    } else if (!EMAIL_PATTERN.test(email.trim())) {
      errors.push({ field: 'email', message: 'неверный формат' });
    } else {
      out.email = normalizeEmail(email);
    }
  }

  if (!partial || has('group_name')) {
    const group = body.group_name;
    if (group === undefined || group === null || (typeof group === 'string' && group.trim() === '')) {
      errors.push({ field: 'group_name', message: 'обязательное поле' });
    } else if (typeof group !== 'string') {
      errors.push({ field: 'group_name', message: 'формат группы: 3 цифры (478–482)' });
    } else if (!ALLOWED_GROUPS.includes(group.trim())) {
      errors.push({ field: 'group_name', message: 'формат группы: 3 цифры (478–482)' });
    } else {
      out.group_name = group.trim();
    }
  }

  if (has('age') && body.age !== undefined && body.age !== null) {
    const age = body.age;
    if (typeof age !== 'number' || !Number.isInteger(age)) {
      errors.push({ field: 'age', message: 'целое число от 16 до 100' });
    } else if (age < 16) {
      errors.push({ field: 'age', message: 'минимум 16' });
    } else if (age > 100) {
      errors.push({ field: 'age', message: 'максимум 100' });
    } else {
      out.age = age;
    }
  }

  if (has('course') && body.course !== undefined && body.course !== null) {
    const course = body.course;
    if (typeof course !== 'number' || !Number.isInteger(course)) {
      errors.push({ field: 'course', message: 'целое число от 1 до 4' });
    } else if (course < 1) {
      errors.push({ field: 'course', message: 'минимум 1' });
    } else if (course > 4) {
      errors.push({ field: 'course', message: 'максимум 4' });
    } else {
      out.course = course;
    }
  }

  if (partial && Object.keys(out).length === 0 && errors.length === 0) {
    errors.push({ field: 'body', message: 'нужно передать хотя бы одно поле' });
  }
  if (errors.length > 0) throw new ValidationError(errors);
  return out;
}

class User {
  static collection = null;

  static setCollection(collection) {
    User.collection = collection;
  }

  static getCollection() {
    if (!User.collection) throw new Error('Коллекция users не подключена');
    return User.collection;
  }

  static async ensureIndexes() {
    await User.getCollection().createIndex({ email: 1 }, { unique: true, name: 'email_1' });
    await User.getCollection().createIndex({ created_at: -1 }, { name: 'created_at_-1' });
  }

  static async findAll() {
    return User.getCollection().find({ deleted_at: null }).sort({ created_at: 1, _id: 1 }).toArray();
  }

  static async findById(id) {
    const objectId = toObjectId(id);
    if (!objectId) return null;
    return User.getCollection().findOne({ _id: objectId, deleted_at: null });
  }

  static async findByEmail(email) {
    return User.getCollection().findOne({ email: normalizeEmail(email), deleted_at: null });
  }

  static async create(data) {
    const input = validateFields(data, false);
    const existing = await User.findByEmail(input.email);
    if (existing) throw new ConflictError('Email already exists');
    const now = new Date();
    const document = {
      name: input.name,
      email: input.email,
      group_name: input.group_name,
      ...(input.age !== undefined ? { age: input.age } : {}),
      ...(input.course !== undefined ? { course: input.course } : {}),
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    try {
      const result = await User.getCollection().insertOne(document);
      return { _id: result.insertedId, ...document };
    } catch (error) {
      if (error.code === 11000) throw new ConflictError('Email already exists');
      throw error;
    }
  }

  static async update(id, data) {
    const objectId = toObjectId(id);
    if (!objectId) throw new NotFoundError('User not found');
    const input = validateFields(data, true);
    const existing = await User.getCollection().findOne({ _id: objectId, deleted_at: null });
    if (!existing) throw new NotFoundError('User not found');
    if (input.email && input.email !== existing.email) {
      const duplicate = await User.findByEmail(input.email);
      if (duplicate && String(duplicate._id) !== String(existing._id)) {
        throw new ConflictError('Email already exists');
      }
    }
    try {
      const result = await User.getCollection().findOneAndUpdate(
        { _id: objectId, deleted_at: null },
        { $set: { ...input, updated_at: new Date() } },
        { returnDocument: 'after' },
      );
      const updated = result && result.value !== undefined ? result.value : result;
      if (!updated) throw new NotFoundError('User not found');
      return updated;
    } catch (error) {
      if (error.code === 11000) throw new ConflictError('Email already exists');
      throw error;
    }
  }

  static async delete(id) {
    const objectId = toObjectId(id);
    if (!objectId) throw new NotFoundError('User not found');
    const result = await User.getCollection().findOneAndDelete({ _id: objectId, deleted_at: null });
    const deleted = result && result.value !== undefined ? result.value : result;
    if (!deleted) throw new NotFoundError('User not found');
    return deleted;
  }
}

User.errors = {
  createError,
  ValidationError,
  ConflictError,
  NotFoundError,
};

module.exports = User;
