'use strict';

const {
  validateStudentId,
  validateCreateStudent,
  validateUpdateStudent,
  validateListOptions,
} = require('../../lib/validation');
const { ValidationError, NotFoundError } = require('../../lib/errors');

class StudentService {
  constructor({ db, studentModel, groupModel }) {
    this.db = db;
    this.studentModel = studentModel;
    this.groupModel = groupModel;
  }

  async ensureGroupExists(groupName) {
    const group = await this.groupModel.findByName(this.db, groupName);
    if (!group) {
      throw new ValidationError(`Группа ${groupName} не найдена`, 'GROUP_NOT_FOUND');
    }
    return group;
  }

  async list(options = {}) {
    const normalized = validateListOptions(options);
    const result = await this.studentModel.findAll(this.db, normalized);
    const pages = Math.ceil(result.total / normalized.limit);
    return {
      data: result.data,
      pagination: {
        total: result.total,
        limit: normalized.limit,
        offset: normalized.offset,
        pages,
      },
    };
  }

  async getById(id) {
    const studentId = validateStudentId(id);
    const row = await this.studentModel.findById(this.db, studentId);
    if (!row) throw new NotFoundError('Студент не найден', 'STUDENT_NOT_FOUND');
    return row;
  }

  async create(data) {
    const student = validateCreateStudent(data);
    await this.ensureGroupExists(student.group_name);
    return this.studentModel.create(this.db, student);
  }

  async update(id, data) {
    const studentId = validateStudentId(id);
    const changes = validateUpdateStudent(data);
    if (changes.group_name !== undefined) {
      await this.ensureGroupExists(changes.group_name);
    }
    const result = await this.studentModel.update(this.db, studentId, changes);
    if (result.affectedRows === 0 || !result.data) {
      throw new NotFoundError('Студент не найден', 'STUDENT_NOT_FOUND');
    }
    return result.data;
  }

  async delete(id) {
    const studentId = validateStudentId(id);
    const affectedRows = await this.studentModel.delete(this.db, studentId);
    if (affectedRows === 0) {
      throw new NotFoundError('Студент не найден', 'STUDENT_NOT_FOUND');
    }
    return { id: studentId, deleted: true };
  }

  async stats() {
    return this.studentModel.getStats(this.db);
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
    for (const student of normalized) {
      await this.ensureGroupExists(student.group_name);
    }

    const connection = await this.db.getConnection();
    try {
      await connection.beginTransaction();
      for (const student of normalized) {
        await this.studentModel.create(connection, student);
      }
      await connection.commit();
      return { created: normalized.length, transaction: 'committed' };
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        error.rollbackError = rollbackError.message;
      }
      error.transaction = 'rolled_back';
      throw error;
    } finally {
      connection.release();
    }
  }
}

module.exports = { StudentService };
