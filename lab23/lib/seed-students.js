'use strict';

const { GROUPS, GROUP, OTHER_GROUP, round } = require('./common');

const FIRST_NAMES = [
  'Иван', 'Мария', 'Пётр', 'Ольга', 'Анна',
  'Олег', 'Сергей', 'Елена', 'Дмитрий', 'Татьяна',
];
const LAST_NAMES = [
  'Иванов', 'Петрова', 'Смирнов', 'Кузнецова', 'Соколов',
  'Попова', 'Лебедев', 'Новикова', 'Морозов', 'Волкова',
];

function groupForIndex(index, total) {
  const ratio = total <= 0 ? 0 : index / total;
  if (ratio < 0.4) return GROUP;
  if (ratio < 0.75) return OTHER_GROUP;
  return GROUPS[2];
}

function nameForIndex(index) {
  const first = FIRST_NAMES[index % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length];
  return `${first} ${last}`;
}

function gradeForIndex(index) {
  return round(2.7 + ((index * 37) % 231) / 100, 2);
}

function buildSeedStudents(count = 100) {
  return Array.from({ length: count }, (_, index) => ({
    name: nameForIndex(index),
    group_name: groupForIndex(index, count),
    course: (index % 4) + 1,
    grade: gradeForIndex(index),
    email: `student${String(index + 1).padStart(4, '0')}@student.example`,
    created_at: new Date(Date.UTC(2024, 0, 1 + (index % 360))),
  }));
}

function buildBigStudent(index, total = 1_000_000) {
  return {
    name: nameForIndex(index),
    group_name: groupForIndex(index, total),
    course: (index % 4) + 1,
    grade: gradeForIndex(index),
    email: `s${String(index).padStart(7, '0')}@student.example`,
    created_at: new Date(Date.UTC(2024, 0, 1 + (index % 360))),
  };
}

module.exports = {
  FIRST_NAMES,
  LAST_NAMES,
  groupForIndex,
  nameForIndex,
  gradeForIndex,
  buildSeedStudents,
  buildBigStudent,
};
