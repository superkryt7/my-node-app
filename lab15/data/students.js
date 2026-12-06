/**
 * Генерация и хранение студентов для заданий 4-5.
 * 50 студентов создаются при запуске сервера на основе номера группы.
 */

const config = require('../config');

const maleFirstNames = [
  'Александр',
  'Алексей',
  'Андрей',
  'Артём',
  'Владимир',
  'Дмитрий',
  'Егор',
  'Иван',
  'Кирилл',
  'Максим',
  'Михаил',
  'Никита',
  'Павел',
  'Роман',
  'Сергей',
];

const femaleFirstNames = [
  'Анна',
  'Алиса',
  'Виктория',
  'Дарья',
  'Екатерина',
  'Елена',
  'Ирина',
  'Ксения',
  'Мария',
  'Наталья',
  'Ольга',
  'Полина',
  'София',
  'Татьяна',
  'Юлия',
];

const lastNames = [
  'Иванов',
  'Смирнов',
  'Кузнецов',
  'Попов',
  'Васильев',
  'Петров',
  'Соколов',
  'Михайлов',
  'Новиков',
  'Фёдоров',
  'Морозов',
  'Волков',
  'Алексеев',
  'Лебедев',
  'Семёнов',
  'Егоров',
  'Павлов',
  'Козлов',
  'Степанов',
  'Николаев',
];

const SORT_FIELDS = new Set(['id', 'name', 'group', 'course']);

/**
 * Строит имя группы на основе базовой группы.
 * Например, для "ББМО-01-23" и index=2 получится "ББМО-03-23".
 * @param {number} index
 * @returns {string}
 */
function buildGroupName(index) {
  const match = config.baseGroup.match(/^(.*?)(\d{2})-(\d{2})$/);

  if (!match) {
    return config.baseGroup;
  }

  const [, prefix, number, year] = match;
  const nextNumber = String(Number(number) + index).padStart(2, '0');

  return `${prefix}${nextNumber}-${year}`;
}

/**
 * Извлекает номер группы из строки вида "ББМО-03-23".
 * @param {string} group
 * @returns {number|null}
 */
function extractGroupNumber(group) {
  const match = group.match(/-(\d{2})-\d{2}$/);
  return match ? Number(match[1]) : null;
}

/**
 * Генерирует студентов детерминированно, чтобы данные
 * были одинаковыми при каждом запуске сервера.
 * @param {number} count
 * @returns {Array<{id: number, name: string, group: string, course: number}>}
 */
function generateStudents(count) {
  const groups = Array.from({ length: 5 }, (_, index) =>
    buildGroupName(index)
  );

  const students = [];

  for (let index = 0; index < count; index += 1) {
    const isFemale = index % 2 === 1;
    const firstName = isFemale
      ? femaleFirstNames[index % femaleFirstNames.length]
      : maleFirstNames[index % maleFirstNames.length];
    const lastNameBase = lastNames[(index * 3) % lastNames.length];
    const lastName = isFemale ? `${lastNameBase}а` : lastNameBase;

    students.push({
      id: index + 1,
      name: `${lastName} ${firstName}`,
      group: groups[index % groups.length],
      course: (index % 4) + 1,
    });
  }

  return students;
}

let students = generateStudents(config.studentCount);
let nextId = students.length + 1;

/**
 * Возвращает копию списка студентов.
 */
function list() {
  return students.map((student) => ({ ...student }));
}

/**
 * Находит студента по ID.
 * @param {number} id
 */
function find(id) {
  const student = students.find((item) => item.id === id);
  return student ? { ...student } : null;
}

/**
 * Создаёт студента с автоматическим ID.
 * @param {{name: string, group: string, course: number}} data
 */
function create(data) {
  const student = {
    id: nextId,
    name: data.name,
    group: data.group,
    course: data.course,
  };

  nextId += 1;
  students.push(student);

  return { ...student };
}

/**
 * Обновляет данные студента.
 * @param {number} id
 * @param {{name?: string, group?: string, course?: number}} changes
 */
function update(id, changes) {
  const index = students.findIndex((item) => item.id === id);

  if (index === -1) {
    return null;
  }

  students[index] = { ...students[index], ...changes };
  return { ...students[index] };
}

/**
 * Удаляет студента по ID.
 * @param {number} id
 */
function remove(id) {
  const index = students.findIndex((item) => item.id === id);

  if (index === -1) {
    return null;
  }

  const [removed] = students.splice(index, 1);
  return { ...removed };
}

/**
 * Проверяет допустимое поле сортировки.
 * @param {string} sort
 * @returns {boolean}
 */
function isValidSort(sort) {
  if (!sort) {
    return true;
  }

  const field = sort.startsWith('-') ? sort.slice(1) : sort;
  return SORT_FIELDS.has(field);
}

/**
 * Сортирует список студентов.
 * @param {Array<Object>} items
 * @param {string} sort - например, "name", "-name", "course"
 */
function applySort(items, sort) {
  if (!sort) {
    return items;
  }

  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;
  const factor = descending ? -1 : 1;

  return [...items].sort((a, b) => {
    if (field === 'id' || field === 'course') {
      return (a[field] - b[field]) * factor;
    }

    return String(a[field]).localeCompare(String(b[field]), 'ru') * factor;
  });
}

/**
 * Фильтрация, поиск, сортировка и пагинация.
 * @param {Object} options
 * @param {string} [options.group]
 * @param {string} [options.search]
 * @param {string} [options.sort]
 * @param {number} options.limit
 * @param {number} options.offset
 */
function query({ group, search, sort, limit, offset }) {
  let result = students.map((student) => ({ ...student }));

  if (group) {
    const needle = group.trim().toLowerCase();
    result = result.filter(
      (student) => student.group.toLowerCase() === needle
    );
  }

  if (search) {
    const needle = search.trim().toLowerCase();
    result = result.filter((student) =>
      student.name.toLowerCase().includes(needle)
    );
  }

  result = applySort(result, sort);

  const total = result.length;
  const page = result.slice(offset, offset + limit);

  return { total, students: page };
}

/**
 * Статистика по группам — вычисления на основе номера группы.
 * @returns {Array<Object>}
 */
function groupStats() {
  const map = new Map();

  for (const student of students) {
    const item = map.get(student.group) || {
      group: student.group,
      groupNumber: extractGroupNumber(student.group),
      count: 0,
      courseSum: 0,
    };

    item.count += 1;
    item.courseSum += student.course;
    map.set(student.group, item);
  }

  return [...map.values()]
    .map(({ courseSum, ...rest }) => ({
      ...rest,
      averageCourse: Number((courseSum / rest.count).toFixed(2)),
    }))
    .sort((a, b) => (a.groupNumber ?? 0) - (b.groupNumber ?? 0));
}

module.exports = {
  list,
  find,
  create,
  update,
  remove,
  query,
  groupStats,
  isValidSort,
  buildGroupName,
  extractGroupNumber,
};
