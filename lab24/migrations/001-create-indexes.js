'use strict';

const User = require('../src/models/user');
const LoginAttempt = require('../src/models/login-attempt');

module.exports = {
  id: '001-create-indexes',
  name: 'Индексы коллекций users и login_attempts',
  async up(db) {
    User.setCollection(db.collection('users'));
    LoginAttempt.setCollection(db.collection('login_attempts'));
    await User.ensureIndexes();
    await LoginAttempt.ensureIndexes();
  },
};
