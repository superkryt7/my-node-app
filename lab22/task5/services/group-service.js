'use strict';

const { validateStudentId, validateGroupInput } = require('../../lib/validation');
const { NotFoundError } = require('../../lib/errors');

class GroupService {
  constructor({ db, groupModel, studentService }) {
    this.db = db;
    this.groupModel = groupModel;
    this.studentService = studentService;
  }

  async list() {
    return this.groupModel.findAll(this.db);
  }

  async create(data) {
    const group = validateGroupInput(data);
    return this.groupModel.create(this.db, group);
  }

  async getStudents(id, query = {}) {
    const groupId = validateStudentId(id);
    const group = await this.groupModel.findById(this.db, groupId);
    if (!group) throw new NotFoundError('Группа не найдена', 'GROUP_NOT_FOUND');
    const options = { ...query, group_name: group.name };
    const result = await this.studentService.list(options);
    return {
      group,
      data: result.data,
      pagination: result.pagination,
    };
  }
}

module.exports = { GroupService };
