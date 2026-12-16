'use strict';

const { ValidationError } = require('./errors');

const GROUP_PATTERN = /^\d{3}$/;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const SORT_FIELDS = {
  name: 'name',
  grade: 'grade',
  created_at: 'created_at',
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function normalizeNumber(value, name, options = {}) {
  const { integer = false, min, max, defaultValue } = options;
  if (value === undefined || value === null || value === '') {
    if (defaultValue !== undefined) return defaultValue;
    throw new ValidationError(`${name} обязательно`);
  }
  let number = value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) {
      throw new ValidationError(`${name} должен быть числом`);
    }
    number = Number(text);
  }
  if (typeof number !== 'number' || !Number.isFinite(number)) {
    throw new ValidationError(`${name} должен быть числом`);
  }
  if (integer && !Number.isInteger(number)) {
    throw new ValidationError(`${name} должен быть целым числом`);
  }
  if (min !== undefined && max !== undefined && (number < min || number > max)) {
    throw new ValidationError(`${name} должен быть от ${min} до ${max}`);
  }
  if (min !== undefined && number < min) {
    throw new ValidationError(`${name} должен быть не меньше ${min}`);
  }
  if (max !== undefined && number > max) {
    throw new ValidationError(`${name} должен быть не больше ${max}`);
  }
  return number;
}

function validateName(name) {
  if (typeof name !== 'string') {
    throw new ValidationError('name обязательно и должно быть строкой');
  }
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    throw new ValidationError('name слишком короткое (мин. 2 символа)');
  }
  if (trimmed.length > 100) {
    throw new ValidationError('name слишком длинное (макс. 100 символов)');
  }
  return trimmed;
}

function validateGroupName(groupName) {
  if (typeof groupName !== 'string' || groupName.trim() === '') {
    throw new ValidationError('group_name обязательно');
  }
  const value = groupName.trim();
  if (!GROUP_PATTERN.test(value)) {
    throw new ValidationError('group_name должен состоять из 3 цифр (например, 478)');
  }
  return value;
}

function validateCourse(course) {
  if (typeof course !== 'number' || !Number.isInteger(course) || course < 1 || course > 4) {
    throw new ValidationError('course должен быть целым числом от 1 до 4');
  }
  return course;
}

function validateGrade(grade, options = {}) {
  const { allowNull = true } = options;
  if (grade === null || grade === undefined) {
    if (allowNull) return null;
    throw new ValidationError('grade обязательно');
  }
  if (typeof grade !== 'number' || !Number.isFinite(grade) || grade < 0 || grade > 5) {
    throw new ValidationError('grade должен быть числом от 0 до 5 или NULL');
  }
  return Math.round(grade * 100) / 100;
}

function validateStudentId(id) {
  let value = id;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    value = Number(value.trim());
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new ValidationError('id должен быть положительным целым числом');
  }
  return value;
}

function validateCreateStudent(data) {
  if (!isPlainObject(data)) {
    throw new ValidationError('Данные студента должны быть объектом');
  }
  return {
    name: validateName(data.name),
    group_name: validateGroupName(data.group_name),
    course: validateCourse(data.course),
    grade: validateGrade(data.grade),
  };
}

function validateUpdateStudent(data) {
  if (!isPlainObject(data)) {
    throw new ValidationError('Данные студента должны быть объектом');
  }
  const result = {};
  if (hasOwn(data, 'name')) result.name = validateName(data.name);
  if (hasOwn(data, 'group_name')) result.group_name = validateGroupName(data.group_name);
  if (hasOwn(data, 'course')) result.course = validateCourse(data.course);
  if (hasOwn(data, 'grade')) result.grade = validateGrade(data.grade);
  if (Object.keys(result).length === 0) {
    throw new ValidationError('Нужно указать хотя бы одно поле для обновления');
  }
  return result;
}

function validateGroupInput(data) {
  if (!isPlainObject(data)) {
    throw new ValidationError('Данные группы должны быть объектом');
  }
  return { name: validateGroupName(data.name) };
}

function validateListOptions(options = {}) {
  if (!isPlainObject(options)) {
    throw new ValidationError('Параметры списка должны быть объектом');
  }
  const limit = normalizeNumber(options.limit, 'limit', {
    integer: true,
    min: 1,
    max: MAX_LIMIT,
    defaultValue: DEFAULT_LIMIT,
  });
  const offset = normalizeNumber(options.offset, 'offset', {
    integer: true,
    min: 0,
    defaultValue: 0,
  });

  let group_name;
  if (options.group_name !== undefined && options.group_name !== null && options.group_name !== '') {
    group_name = validateGroupName(options.group_name);
  }

  let course;
  if (options.course !== undefined && options.course !== null && options.course !== '') {
    course = validateCourse(normalizeNumber(options.course, 'course', { integer: true }));
  }

  let grade_min;
  if (options.grade_min !== undefined && options.grade_min !== null && options.grade_min !== '') {
    grade_min = validateGrade(
      normalizeNumber(options.grade_min, 'grade_min', { min: 0, max: 5 })
    );
  }

  let grade_max;
  if (options.grade_max !== undefined && options.grade_max !== null && options.grade_max !== '') {
    grade_max = validateGrade(
      normalizeNumber(options.grade_max, 'grade_max', { min: 0, max: 5 })
    );
  }

  if (grade_min !== undefined && grade_max !== undefined && grade_min > grade_max) {
    throw new ValidationError('grade_min не может быть больше grade_max');
  }

  let sortBy;
  if (options.sortBy !== undefined && options.sortBy !== null && options.sortBy !== '') {
    const raw = String(options.sortBy);
    const key = raw === 'createdAt' ? 'created_at' : raw;
    if (!SORT_FIELDS[key]) {
      throw new ValidationError('sortBy должен быть одним из: name, grade, created_at');
    }
    sortBy = key;
  }

  let sortOrder;
  if (options.sortOrder !== undefined && options.sortOrder !== null && options.sortOrder !== '') {
    const order = String(options.sortOrder).toLowerCase();
    if (order !== 'asc' && order !== 'desc') {
      throw new ValidationError('sortOrder должен быть asc или desc');
    }
    sortOrder = order;
  }

  return {
    limit,
    offset,
    group_name,
    course,
    grade_min,
    grade_max,
    sortBy: sortBy || 'id',
    sortOrder: sortOrder || (sortBy ? 'asc' : 'asc'),
  };
}

function validateSearchQuery(query) {
  if (typeof query !== 'string' || query.trim().length === 0) {
    throw new ValidationError('Поисковый запрос не должен быть пустым');
  }
  const value = query.trim();
  if (value.length > 100) {
    throw new ValidationError('Поисковый запрос слишком длинный (макс. 100 символов)');
  }
  return value;
}

module.exports = {
  GROUP_PATTERN,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  SORT_FIELDS,
  validateName,
  validateGroupName,
  validateCourse,
  validateGrade,
  validateStudentId,
  validateCreateStudent,
  validateUpdateStudent,
  validateGroupInput,
  validateListOptions,
  validateSearchQuery,
};
