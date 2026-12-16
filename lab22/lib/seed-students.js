'use strict';

const { round } = require('./common');

const COURSE_PATTERN = [1, 2, 1, 2, 3, 1, 2, 4, 1, 2, 3, 2, 1, 3, 4, 2, 1, 2, 3, 4];

function buildUniqueNameGrid() {
  const maleFirst = ['Иван', 'Пётр', 'Олег', 'Дмитрий', 'Сергей', 'Алексей', 'Павел', 'Роман', 'Максим', 'Артём'];
  const maleLast = ['Иванов', 'Петров', 'Сидоров', 'Кузнецов', 'Волков', 'Лебедев', 'Соколов', 'Орлов', 'Фёдоров', 'Зайцев'];
  const femaleFirst = ['Мария', 'Анна', 'Ольга', 'Елена', 'Наталья', 'Ирина', 'Татьяна', 'Светлана', 'Юлия', 'Ксения'];
  const femaleLast = ['Петрова', 'Соколова', 'Смирнова', 'Морозова', 'Козлова', 'Новикова', 'Павлова', 'Семёнова', 'Голубева', 'Виноградова'];
  const names = [];
  for (let last = 0; last < maleLast.length; last += 1) {
    for (let first = 0; first < maleFirst.length; first += 1) {
      names.push(`${maleFirst[first]} ${maleLast[last]}`);
    }
  }
  for (let last = 0; last < femaleLast.length; last += 1) {
    for (let first = 0; first < femaleFirst.length; first += 1) {
      names.push(`${femaleFirst[first]} ${femaleLast[last]}`);
    }
  }
  return names;
}

function buildSeedStudents(count = 100) {
  if (count > 100) {
    throw new Error('Генератор поддерживает не более 100 студентов');
  }
  const groups = [
    ...Array(40).fill('478'),
    ...Array(35).fill('479'),
    ...Array(25).fill('480'),
  ];
  const overrides = new Map([
    [0, 'Иван Иванов'],
    [1, 'Мария Петрова'],
    [2, 'Пётр Сидоров'],
    [14, 'Иван Петров'],
    [41, 'Иван Сидоров'],
  ]);
  const used = new Set(overrides.values());
  const grid = buildUniqueNameGrid().filter((name) => !used.has(name) && !name.includes('Иван'));
  let gridIndex = 0;
  const students = [];
  for (let index = 0; index < count; index += 1) {
    let name = overrides.get(index);
    if (!name) {
      name = grid[gridIndex];
      gridIndex += 1;
      used.add(name);
    }
    let grade;
    if (index === 0) grade = 4.5;
    else if (index === 1) grade = 3.8;
    else if (index === 2) grade = 4.2;
    else if (index === 3) grade = 5.0;
    else if (index === 4) grade = 2.5;
    else grade = round(2.5 + ((index * 47 + 13) % 251) / 100, 2);
    students.push({
      name,
      group_name: groups[index],
      course: COURSE_PATTERN[index % COURSE_PATTERN.length],
      grade,
    });
  }
  return students;
}

module.exports = { buildSeedStudents, buildUniqueNameGrid, COURSE_PATTERN };
