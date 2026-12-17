'use strict';

class LoginAttempt {
  static collection = null;

  static setCollection(collection) {
    LoginAttempt.collection = collection;
  }

  static getCollection() {
    if (!LoginAttempt.collection) throw new Error('Коллекция login_attempts не настроена');
    return LoginAttempt.collection;
  }

  static async ensureIndexes() {
    await LoginAttempt.getCollection().createIndex({ created_at: -1 }, { name: 'created_at_-1' });
    return ['created_at_-1'];
  }

  static async record(data) {
    const document = {
      email: String(data.email || '').trim().toLowerCase(),
      ip: data.ip || null,
      user_agent: data.userAgent || null,
      success: Boolean(data.success),
      reason: data.reason || (data.success ? 'ok' : 'failed'),
      created_at: new Date(),
    };
    await LoginAttempt.getCollection().insertOne(document);
    return document;
  }

  static async listRecent(limit = 20) {
    return LoginAttempt.getCollection()
      .find({}, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .limit(limit)
      .toArray();
  }

  static async clear() {
    return LoginAttempt.getCollection().deleteMany({});
  }
}

module.exports = LoginAttempt;
