'use strict';

class GroupModel {
  async findAll(db) {
    const [rows] = await db.query(
      `SELECT g.id, g.name, g.created_at, COUNT(s.id) AS student_count
       FROM groups g
       LEFT JOIN students s ON s.group_name = g.name
       GROUP BY g.id, g.name, g.created_at
       ORDER BY g.name`
    );
    return rows.map((row) => ({ ...row, student_count: Number(row.student_count) }));
  }

  async findById(db, id) {
    const [rows] = await db.query(
      'SELECT id, name, created_at FROM groups WHERE id = ?',
      [id]
    );
    return rows[0] || null;
  }

  async findByName(db, name) {
    const [rows] = await db.query(
      'SELECT id, name, created_at FROM groups WHERE name = ?',
      [name]
    );
    return rows[0] || null;
  }

  async create(db, group) {
    const [result] = await db.query('INSERT INTO groups (name) VALUES (?)', [group.name]);
    return this.findById(db, result.insertId);
  }
}

module.exports = { GroupModel };
