/**
 * Валидация входных данных для API пользователей и студентов.
 */

const HttpError = require('./http-error');

/**
 * Проверяет, что значение — непустая строка.
 * @param {*} value
 * @returns {boolean}
 */
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Проверяет, что тело запроса — обычный объект.
 * @param {*} body
 */
function assertObjectBody(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Тело запроса должно быть JSON-объектом');
  }
}

/**
 * Валидирует данные пользователя (/api/users).
 * @param {Object} body
 * @param {{partial?: boolean}} [options] - partial=true для PUT
 * @returns {{name?: string, group?: string}}
 */
function validateUserPayload(body, { partial = false } = {}) {
  assertObjectBody(body);

  const errors = [];
  const data = {};

  if (!partial || body.name !== undefined) {
    if (!isNonEmptyString(body.name) || body.name.trim().length < 2) {
      errors.push('Поле "name" должно быть строкой не короче 2 символов');
    } else {
      data.name = body.name.trim();
    }
  }

  if (!partial || body.group !== undefined) {
    if (!isNonEmptyString(body.group)) {
      errors.push('Поле "group" обязательно и должно быть непустой строкой');
    } else {
      data.group = body.group.trim();
    }
  }

  if (errors.length > 0) {
    throw new HttpError(400, errors.join('; '), { errors });
  }

  return data;
}

/**
 * Валидирует данные студента (/students).
 * @param {Object} body
 * @param {{partial?: boolean}} [options] - partial=true для PUT
 * @returns {{name?: string, group?: string, course?: number}}
 */
function validateStudentPayload(body, { partial = false } = {}) {
  assertObjectBody(body);

  const errors = [];
  const data = {};

  if (!partial || body.name !== undefined) {
    if (!isNonEmptyString(body.name) || body.name.trim().length < 2) {
      errors.push('Поле "name" должно быть строкой не короче 2 символов');
    } else {
      data.name = body.name.trim();
    }
  }

  if (!partial || body.group !== undefined) {
    if (!isNonEmptyString(body.group)) {
      errors.push('Поле "group" обязательно и должно быть непустой строкой');
    } else if (!/^\d{3,6}$/.test(body.group.trim())) {
      errors.push(
        'Поле "group" должно состоять из цифр (например, "478")'
      );
    } else {
      data.group = body.group.trim();
    }
  }

  if (!partial || body.course !== undefined) {
    const course = body.course;

    if (!Number.isInteger(course) || course < 1 || course > 4) {
      errors.push('Поле "course" должно быть целым числом от 1 до 4');
    } else {
      data.course = course;
    }
  }

  if (errors.length > 0) {
    throw new HttpError(400, errors.join('; '), { errors });
  }

  return data;
}

module.exports = { validateUserPayload, validateStudentPayload };
