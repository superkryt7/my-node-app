'use strict';

const STUDENT_COLLECTION = 'students';

const STUDENT_JSON_SCHEMA = {
  $jsonSchema: {
    bsonType: 'object',
    required: ['name', 'group_name', 'course', 'created_at'],
    properties: {
      name: {
        bsonType: 'string',
        minLength: 2,
        maxLength: 100,
        description: 'ФИО студента',
      },
      group_name: {
        bsonType: 'string',
        pattern: '^[0-9]{3}$',
        description: 'Учебная группа (3 цифры)',
      },
      course: {
        bsonType: 'int',
        minimum: 1,
        maximum: 4,
        description: 'Курс обучения',
      },
      grade: {
        bsonType: ['double', 'int', 'null'],
        minimum: 0,
        maximum: 5,
        description: 'Средний балл',
      },
      email: {
        bsonType: 'string',
        pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
        description: 'Электронная почта',
      },
      created_at: {
        bsonType: 'date',
        description: 'Дата создания документа',
      },
    },
  },
};

class StudentModel {
  constructor({ collectionName = STUDENT_COLLECTION } = {}) {
    this.collectionName = collectionName;
  }

  async ensureCollection(db) {
    const existing = await db
      .listCollections({ name: this.collectionName }, { nameOnly: true })
      .toArray();
    if (existing.length === 0) {
      await db.createCollection(this.collectionName, {
        validator: STUDENT_JSON_SCHEMA,
        validationLevel: 'strict',
        validationAction: 'error',
      });
      return { created: true, validator: true };
    }
    try {
      await db.command({
        collMod: this.collectionName,
        validator: STUDENT_JSON_SCHEMA,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.code !== 26 && error.codeName !== 'NamespaceNotFound') throw error;
    }
    return { created: false, validator: true };
  }

  async ensureIndexes(db) {
    const collection = db.collection(this.collectionName);
    await collection.createIndex({ group_name: 1 }, { name: 'group_name_1' });
    await collection.createIndex({ name: 'text' }, { name: 'name_text' });
    await collection.createIndex(
      { email: 1 },
      { name: 'email_1', unique: true, sparse: true },
    );
    const indexes = await collection.indexes();
    return indexes.map((index) => index.name);
  }

  get jsonSchema() {
    return STUDENT_JSON_SCHEMA;
  }
}

module.exports = { STUDENT_COLLECTION, STUDENT_JSON_SCHEMA, StudentModel };
