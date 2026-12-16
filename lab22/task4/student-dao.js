'use strict';

const {
  validateStudentId,
  validateCreateStudent,
  validateUpdateStudent,
  validateListOptions,
  validateSearchQuery,
} = require('../lib/validation');
const { round } = require('../lib/common');

const SELECT_COLUMNS = 'id, name, group_name, course, grade, created_at';

class StudentDAO {
  constructor({ pool }) {
    if (!pool) throw new Error('StudentDAO требует пул соединений');
    this.pool = pool;
  }

  async create(data) {
    const student = validateCreateStudent(data);
    const [result] = await this.pool.query(
      'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
      [student.name, student.group_name, student.course, student.grade]
    );
    return this.findById(result.insertId);
  }

  async findById(id) {
    const studentId = validateStudentId(id);
    const [rows] = await this.pool.query(
      `SELECT ${SELECT_COLUMNS} FROM students WHERE id = ?`,
      [studentId]
    );
    return rows[0] || null;
  }

  async findAll(options = {}) {
    const normalized = validateListOptions(options);
    const where = [];
    const params = [];

    if (normalized.group_name !== undefined) {
      where.push('group_name = ?');
      params.push(normalized.group_name);
    }
    if (normalized.course !== undefined) {
      where.push('course = ?');
      params.push(normalized.course);
    }
    if (normalized.grade_min !== undefined) {
      where.push('grade >= ?');
      params.push(normalized.grade_min);
    }
    if (normalized.grade_max !== undefined) {
      where.push('grade <= ?');
      params.push(normalized.grade_max);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [countRows] = await this.pool.query(
      `SELECT COUNT(*) AS total FROM students ${whereSql}`,
      params
    );
    const total = Number(countRows[0].total);
    const sortColumn = normalized.sortBy === 'id' ? 'id' : normalized.sortBy;
    const sortDirection = normalized.sortOrder === 'desc' ? 'DESC' : 'ASC';
    const orderBy = normalized.sortBy === 'id'
      ? 'id ASC'
      : `${sortColumn} ${sortDirection}, id ASC`;
    const [rows] = await this.pool.query(
      `SELECT ${SELECT_COLUMNS} FROM students ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, normalized.limit, normalized.offset]
    );
    const pages = Math.ceil(total / normalized.limit);
    const page = Math.floor(normalized.offset / normalized.limit) + 1;
    return {
      data: rows,
      pagination: {
        total,
        limit: normalized.limit,
        offset: normalized.offset,
        page,
        pages,
      },
    };
  }

  async update(id, data) {
    const studentId = validateStudentId(id);
    const changes = validateUpdateStudent(data);
    const fields = [];
    const params = [];
    for (const [column, value] of Object.entries(changes)) {
      fields.push(`${column} = ?`);
      params.push(value);
    }
    params.push(studentId);
    const [result] = await this.pool.query(
      `UPDATE students SET ${fields.join(', ')} WHERE id = ?`,
      params
    );
    return {
      affectedRows: result.affectedRows,
      changedRows: result.changedRows,
      data: await this.findById(studentId),
    };
  }

  async delete(id) {
    const studentId = validateStudentId(id);
    const [result] = await this.pool.query('DELETE FROM students WHERE id = ?', [studentId]);
    return { affectedRows: result.affectedRows, deleted: result.affectedRows > 0 };
  }

  async search(query) {
    const value = validateSearchQuery(query);
    const pattern = `%${value}%`;
    const [rows] = await this.pool.query(
      `SELECT ${SELECT_COLUMNS} FROM students
       WHERE name LIKE ?
       ORDER BY name ASC, id ASC`,
      [pattern]
    );
    return rows;
  }

  async getStats() {
    const [[summary]] = await this.pool.query(
      `SELECT COUNT(*) AS total,
              AVG(grade) AS averageGrade,
              MIN(grade) AS minGrade,
              MAX(grade) AS maxGrade
       FROM students`
    );
    const [groups] = await this.pool.query(
      'SELECT group_name, COUNT(*) AS count FROM students GROUP BY group_name ORDER BY group_name'
    );
    const [courses] = await this.pool.query(
      'SELECT course, COUNT(*) AS count FROM students GROUP BY course ORDER BY course'
    );
    const byGroup = {};
    for (const row of groups) byGroup[row.group_name] = Number(row.count);
    const byCourse = {};
    for (const row of courses) byCourse[String(row.course)] = Number(row.count);
    return {
      total: Number(summary.total),
      averageGrade: summary.averageGrade === null ? null : round(summary.averageGrade, 2),
      minGrade: summary.minGrade === null ? null : round(summary.minGrade, 2),
      maxGrade: summary.maxGrade === null ? null : round(summary.maxGrade, 2),
      byGroup,
      byCourse,
    };
  }
}

module.exports = { StudentDAO, SELECT_COLUMNS };
