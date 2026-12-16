'use strict';

const { MongoClient, ObjectId } = require('mongodb');
const { getMongoConfig, getClientOptions } = require('./config');

function createClient(overrides = {}) {
  const config = getMongoConfig(overrides);
  const client = new MongoClient(config.uri, getClientOptions(config));
  return { client, config };
}

async function connect(overrides = {}) {
  const { client, config } = createClient(overrides);
  await client.connect();
  return { client, config };
}

async function withClient(overrides, callback) {
  const { client, config } = await connect(overrides);
  try {
    return await callback(client, config);
  } finally {
    await client.close();
  }
}

async function ping(client) {
  return client.db().admin().command({ ping: 1 });
}

async function getServerInfo(client, database) {
  const admin = client.db('admin').admin();
  const [build, databases, hello] = await Promise.all([
    admin.command({ buildInfo: 1 }),
    admin.listDatabases(),
    admin.command({ hello: 1 }),
  ]);
  const db = client.db(database);
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  return {
    version: build.version,
    database,
    databases: databases.databases.map((item) => item.name),
    collections: collections.map((item) => item.name).sort(),
    maxPoolSize: client.options.maxPoolSize,
    setName: hello.setName || null,
    primary: hello.primary || (hello.isWritablePrimary ? hello.me : null),
    hosts: hello.hosts || [],
    isWritablePrimary: Boolean(hello.isWritablePrimary),
  };
}

async function getReplicaSetStatus(client) {
  const admin = client.db('admin').admin();
  try {
    const status = await admin.command({ replSetGetStatus: 1 });
    return {
      set: status.set,
      myState: status.myState,
      members: status.members.map((member) => ({
        name: member.name,
        stateStr: member.stateStr,
        health: member.health,
      })),
      primary: (status.members.find((member) => member.stateStr === 'PRIMARY') || {}).name || null,
    };
  } catch (error) {
    const hello = await admin.command({ hello: 1 });
    return {
      set: hello.setName || null,
      myState: hello.isWritablePrimary ? 1 : 2,
      members: (hello.hosts || []).map((host) => ({
        name: host,
        stateStr: host === hello.primary ? 'PRIMARY' : 'SECONDARY',
        health: 1,
      })),
      primary: hello.primary || (hello.isWritablePrimary ? hello.me : null),
      fallback: error.codeName || error.message,
    };
  }
}

function isValidObjectId(value) {
  if (value instanceof ObjectId) return true;
  if (typeof value !== 'string') return false;
  if (!/^[0-9a-fA-F]{24}$/.test(value)) return false;
  return ObjectId.isValid(value);
}

function toObjectId(value) {
  if (value instanceof ObjectId) return value;
  if (!isValidObjectId(value)) {
    throw new Error(`Некорректный ObjectId: ${value}`);
  }
  return new ObjectId(value);
}

module.exports = {
  MongoClient,
  ObjectId,
  createClient,
  connect,
  withClient,
  ping,
  getServerInfo,
  getReplicaSetStatus,
  isValidObjectId,
  toObjectId,
};
