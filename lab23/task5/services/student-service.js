'use strict';

const { ValidationError } = require('../../lib/errors');
const { validateCreateStudent } = require('../../lib/validation');

class StudentService {
  constructor({ dao }) {
    this.dao = dao;
  }

  async list(options = {}) {
    const result = await this.dao.findAll(options);
    const pages = Math.ceil(result.total / result.options.limit);
    return {
      data: result.data,
      pagination: {
        total: result.total,
        limit: result.options.limit,
        offset: result.options.offset,
        pages,
      },
    };
  }

  async getById(id) {
    return this.dao.findById(id);
  }

  async create(data) {
    return this.dao.create(data);
  }

  async update(id, data) {
    const result = await this.dao.update(id, data);
    return result.data;
  }

  async delete(id) {
    return this.dao.delete(id);
  }

  async stats() {
    return this.dao.getStats();
  }

  async search(query) {
    return this.dao.search(query);
  }

  async createBatch(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new ValidationError('Список студентов должен быть непустым массивом');
    }
    if (items.length > 100) {
      throw new ValidationError('За один раз можно создать не более 100 студентов');
    }
    const normalized = items.map((item, index) => {
      try {
        return validateCreateStudent(item);
      } catch (error) {
        if (error instanceof ValidationError) {
          throw new ValidationError(`Студент #${index + 1}: ${error.message}`, error.code);
        }
        throw error;
      }
    });

    const session = this.dao.client.startSession();
    try {
      session.startTransaction({
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      });
      const result = await this.dao.batchCreate(normalized, { session });
      await session.commitTransaction();
      return {
        inserted: result.insertedCount,
        ids: Object.values(result.insertedIds).map(String),
        transaction: 'committed',
      };
    } catch (error) {
      try {
        await session.abortTransaction();
      } catch (rollbackError) {
        error.rollbackError = rollbackError.message;
      }
      error.transaction = 'rolled_back';
      throw error;
    } finally {
      await session.endSession();
    }
  }
}

module.exports = { StudentService };
