'use strict';

const path = require('path');
const bcrypt = require('bcryptjs');
const { MongoClient } = require('mongodb');
const { getConfig, getClientOptions } = require('../src/config');
const User = require('../src/models/user');
const LoginAttempt = require('../src/models/login-attempt');
const { runMigrations } = require('../migrations/runner');

const TOTAL_USERS = 100;
const GROUPS = [
  ...Array(40).fill('478'),
  ...Array(35).fill('479'),
  ...Array(25).fill('480'),
];
const COURSE_PATTERN = [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4];
const FIRST_NAMES = [
  'Иван', 'Мария', 'Пётр', 'Анна', 'Иван', 'Ольга', 'Дмитрий', 'Елена', 'Иван', 'Наталья',
  'Сергей', 'Татьяна', 'Алексей', 'Ирина', 'Иван', 'Светлана', 'Михаил', 'Екатерина', 'Павел', 'Марина',
];
const LAST_NAMES = [
  'Иванов', 'Петров', 'Сидоров', 'Смирнов', 'Кузнецов', 'Попов', 'Васильев', 'Соколов',
  'Михайлов', 'Новиков', 'Фёдоров', 'Морозов', 'Волков', 'Алексеев', 'Лебедев',
];

const DEMO_ACCOUNTS = [
  {
    email: 'admin@student.example',
    name: 'Администратор Системы',
    age: 30,
    role: 'admin',
    password: 'Admin478!',
  },
  {
    email: 'moderator@student.example',
    name: 'Модератор Пользователей',
    age: 25,
    role: 'moderator',
    password: 'Moder478!',
  },
  {
    email: 'ivan.ivanov@student.example',
    name: 'Иван Иванов',
    age: 20,
    role: 'user',
    password: 'User478!',
  },
  {
    email: 'maria.petrova@student.example',
    name: 'Мария Петрова',
    age: 19,
    role: 'user',
    password: 'User478!',
  },
];

function pad(value, length = 3) {
  return String(value).padStart(length, '0');
}

async function buildSeedUsers(options = {}) {
  const bcryptLib = options.bcrypt || bcrypt;
  const rounds = options.bcryptRounds || 10;
  const now = options.now instanceof Date ? options.now.getTime() : Date.now();
  const hashes = {};
  for (const account of DEMO_ACCOUNTS) {
    if (!hashes[account.password]) {
      hashes[account.password] = await bcryptLib.hash(account.password, rounds);
    }
  }
  const users = [];
  for (let index = 0; index < TOTAL_USERS; index += 1) {
    const group_name = GROUPS[index];
    const course = COURSE_PATTERN[index % COURSE_PATTERN.length];
    const created_at = new Date(now - index * 24 * 60 * 60 * 1000);
    let user;
    if (index < DEMO_ACCOUNTS.length) {
      const account = DEMO_ACCOUNTS[index];
      user = {
        name: account.name,
        email: account.email,
        group_name,
        age: account.age,
        course,
        role: account.role,
        passwordHash: hashes[account.password],
      };
    } else {
      const firstName = FIRST_NAMES[(index * 7) % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(index * 11) % LAST_NAMES.length];
      user = {
        name: `${firstName} ${lastName}`,
        email: `user${pad(index + 1)}@student.example`,
        group_name,
        age: 16 + ((index * 7) % 15),
        course,
        role: 'user',
        passwordHash: hashes['User478!'],
      };
    }
    users.push({
      ...user,
      refreshTokens: [],
      created_at,
      updated_at: created_at,
      deleted_at: null,
    });
  }
  return users;
}

async function seedDatabase(db, options = {}) {
  const bcryptRounds = options.bcryptRounds || 10;
  User.setCollection(db.collection('users'));
  LoginAttempt.setCollection(db.collection('login_attempts'));
  await runMigrations(db, { logger: options.logger });
  const usersCollection = db.collection('users');
  const removed = await usersCollection.deleteMany({});
  await db.collection('login_attempts').deleteMany({});
  const users = await buildSeedUsers({
    bcryptRounds,
    now: options.now,
    bcrypt: options.bcrypt,
  });
  await usersCollection.insertMany(users);

  const byGroup = {};
  const byCourse = {};
  for (const user of users) {
    byGroup[user.group_name] = (byGroup[user.group_name] || 0) + 1;
    byCourse[user.course] = (byCourse[user.course] || 0) + 1;
  }
  return {
    removed: removed.deletedCount || 0,
    inserted: users.length,
    bcryptRounds,
    byGroup,
    byCourse,
    demoAccounts: DEMO_ACCOUNTS.map(({ email, password, role, name }) => ({ email, password, role, name })),
  };
}

async function main() {
  const config = getConfig();
  const client = new MongoClient(config.mongo.uri, getClientOptions(config));
  try {
    await client.connect();
    const db = client.db(config.mongo.database);
    const summary = await seedDatabase(db, { bcryptRounds: config.bcryptRounds });
    console.log(`[SEED] База данных: ${config.mongo.database}`);
    console.log(`[SEED] Удалено старых пользователей: ${summary.removed}`);
    console.log(`[SEED] Пароли захешированы bcrypt (${summary.bcryptRounds} раундов)`);
    console.log(`[SEED] Добавлено пользователей: ${summary.inserted}`);
    console.log(`[SEED] Группы: ${Object.entries(summary.byGroup).map(([key, value]) => `${key}=${value}`).join(', ')}`);
    console.log(`[SEED] Курсы: ${Object.entries(summary.byCourse).map(([key, value]) => `${key}=${value}`).join(', ')}`);
    console.log('[SEED] Демо-аккаунты:');
    for (const account of summary.demoAccounts) {
      console.log(`[SEED]   ${account.email} / ${account.password} — роль ${account.role}`);
    }
    console.log(`[SEED] Готово (${path.basename(__filename)})`);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[SEED] Ошибка:', error.message);
    process.exit(1);
  });
}

module.exports = {
  TOTAL_USERS,
  DEMO_ACCOUNTS,
  buildSeedUsers,
  seedDatabase,
};
