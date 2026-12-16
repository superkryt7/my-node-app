'use strict';

const { round } = require('../../lib/common');

const SELECT_COLUMNS = 'id, name, group_name, course, grade, created_at';

class StudentModel {
  async create(db, student) {
    const [result] = await db.query(
      'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
      [student.name, student.group_name, student.course, student.grade]
    );
    return this.findById(db, result.insertId);
  }

  async findById(db, id) {
    const [rows] = await db.query(
      `SELECT ${SELECT_COLUMNS} FROM students WHERE id = ?`,
      [id]
    );
    return rows[0] || null;
  }

  async findAll(db, options) {
    const where = [];
    const params = [];
    if (options.group_name !== undefined) {
      where.push('group_name = ?');
      params.push(options.group_name);
    }
    if (options.course !== undefined) {
      where.push('course = ?');
      params.push(options.course);
    }
    if (options.grade_min !== undefined) {
      where.push('grade >= ?');
      params.push(options.grade_min);
    }
    if (options.grade_max !== undefined) {
      where.push('grade <= ?');
      params.push(options.grade_max);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const sortBy = options.sortBy || 'id';
    const sortColumn = sortBy;
    const sortDirection = options.sortOrder === 'desc' ? 'DESC' : 'ASC';
    const orderBy = sortBy === 'id' ? 'id ASC' : `${sortColumn} ${sortDirection}, id ASC`;
    const [countRows] = await db.query(
      `SELECT COUNT(*) AS total FROM students ${whereSql}`,
      params
    );
    const total = Number(countRows[0].total);
    const [rows] = await db.query(
      `SELECT ${SELECT_COLUMNS} FROM students ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, options.limit, options.offset]
    );
    return { data: rows, total };
  }

  async update(db, id, changes) {
    const fields = [];
    const params = [];
    for (const [column, value] of Object.entries(changes)) {
      fields.push(`${column} = ?`);
      params.push(value);
    }
    params.push(id);
    const [result] = await db.query(
      `UPDATE students SET ${fields.join(', ')} WHERE id = ?`,
      params
    );
    return {
      affectedRows: result.affectedRows,
      changedRows: result.changedRows,
      data: await this.findById(db, id),
    };
  }

  async delete(db, id) {
    const [result] = await db.query('DELETE FROM students WHERE id = ?', [id]);
    return result.affectedRows;
  }

  async getStats(db) {
    const [[summary]] = await db.query(
      `SELECT COUNT(*) AS total,
              AVG(grade) AS averageGrade,
              MIN(grade) AS minGrade,
              MAX(grade) AS maxGrade
       FROM students`
    );
    const [groups] = await db.query(
      'SELECT group_name, COUNT(*) AS count FROM students GROUP BY group_name ORDER BY group_name'
    );
    const [courses] = await db.query(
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

module.exports = { StudentModel, SELECT_COLUMNS };
