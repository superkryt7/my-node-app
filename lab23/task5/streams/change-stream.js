'use strict';

const { summarizeChange } = require('../../task4/mongodb-transactions');
const { STUDENT_COLLECTION } = require('../models/student-model');

function createChangeStream(options = {}) {
  const {
    db,
    collectionName = STUDENT_COLLECTION,
    log = console.log,
    onEvent = () => {},
  } = options;
  if (!db) throw new Error('createChangeStream требует db');

  const stream = db.watch(collectionName, [], {
    fullDocument: 'updateLookup',
    maxAwaitTimeMS: 500,
  });
  let closed = false;

  const task = (async () => {
    for await (const change of stream) {
      if (closed) break;
      const summary = summarizeChange(change);
      log(`[CHANGE] ${change.operationType}: ${summary}`);
      try {
        onEvent(change);
      } catch (error) {
        log(`[CHANGE] Ошибка обработчика: ${error.message}`);
      }
    }
  })().catch((error) => {
    if (!closed) log(`[CHANGE] Stream завершился с ошибкой: ${error.message}`);
  });

  async function close() {
    if (closed) return;
    closed = true;
    try {
      await stream.close();
    } catch (error) {
      log(`[CHANGE] Ошибка закрытия: ${error.message}`);
    }
    log('[CHANGE] Change Stream закрыт');
  }

  return { stream, task, close };
}

module.exports = { createChangeStream };
