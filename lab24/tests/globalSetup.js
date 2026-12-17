'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const uriFile = path.join(os.tmpdir(), 'lab24-jest-mongo-uri.json');

module.exports = async () => {
  let uri = process.env.LAB24_TEST_MONGO_URI || '';
  let replset = null;
  if (!uri) {
    const { MongoMemoryReplSet } = require('mongodb-memory-server');
    replset = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    uri = replset.getUri('lab24_test');
  }
  globalThis.__LAB24_REPLSET__ = replset;
  process.env.LAB24_TEST_URI = uri;
  fs.writeFileSync(uriFile, JSON.stringify({ uri }), 'utf8');
};
