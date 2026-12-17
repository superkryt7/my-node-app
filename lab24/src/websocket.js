'use strict';

const { WebSocketServer } = require('ws');
const { toPublicUser } = require('./utils/serializers');
const { logger } = require('./utils/logger');

const WS_GROUP = '478';

function buildChangeNotification(change) {
  const operation = change && change.operationType ? change.operationType : 'unknown';
  if (operation === 'update') {
    const changed = change.updateDescription && change.updateDescription.updatedFields
      ? Object.keys(change.updateDescription.updatedFields)
      : [];
    const onlyTokens = changed.length > 0 && changed.every((field) => field.startsWith('refreshTokens'));
    if (onlyTokens) return null;
  }
  let type = 'user.changed';
  if (operation === 'insert') type = 'user.created';
  else if (operation === 'delete') type = 'user.deleted';
  else if (operation === 'update' || operation === 'replace') {
    type = change.fullDocument && change.fullDocument.deleted_at ? 'user.deleted' : 'user.updated';
  }
  let data = null;
  if (change && change.fullDocument && !change.fullDocument.deleted_at) {
    data = toPublicUser(change.fullDocument);
  } else if (change && change.fullDocument) {
    data = { _id: String(change.fullDocument._id) };
  } else if (change && change.documentKey && change.documentKey._id !== undefined) {
    data = { _id: String(change.documentKey._id) };
  }
  return {
    type,
    operation,
    data,
    group: WS_GROUP,
    at: new Date().toISOString(),
    changeId: change && change._id ? String(change._id) : null,
  };
}

async function startNotificationServer(options = {}) {
  const db = options.db;
  if (!db) throw new Error('startNotificationServer: db is required');
  const port = options.port === undefined ? 3001 : options.port;
  const host = options.host || '127.0.0.1';
  const targetLogger = options.logger || logger;
  const clients = new Set();

  const wss = new WebSocketServer({ port, host });
  await new Promise((resolve, reject) => {
    const onListening = () => {
      wss.off('error', onError);
      resolve();
    };
    const onError = (error) => {
      wss.off('listening', onListening);
      reject(error);
    };
    wss.once('listening', onListening);
    wss.once('error', onError);
  });

  wss.on('connection', (socket) => {
    clients.add(socket);
    socket.on('close', () => clients.delete(socket));
    socket.on('error', () => clients.delete(socket));
    if (socket.readyState === socket.OPEN) {
      socket.send(
        JSON.stringify({
          type: 'connected',
          message: 'WebSocket-уведомления REST API пользователей (ЛР24, группа 478)',
          group: WS_GROUP,
          at: new Date().toISOString(),
        }),
      );
    }
  });

  function broadcast(message) {
    const payload = JSON.stringify(message);
    for (const socket of clients) {
      if (socket.readyState === socket.OPEN) socket.send(payload);
    }
  }

  const changeStream = db.collection('users').watch([], { fullDocument: 'updateLookup' });
  changeStream.on('change', (change) => {
    const message = buildChangeNotification(change);
    if (!message) return;
    targetLogger.info(`[WS] Change Stream: ${message.type} ${message.data ? message.data._id : ''}`, {
      type: message.type,
      operation: message.operation,
      userId: message.data ? message.data._id : null,
      clients: clients.size,
    });
    broadcast(message);
  });
  changeStream.on('error', (error) => {
    targetLogger.error('[WS] Ошибка Change Stream', { error: error.message });
  });

  const address = wss.address();
  const actualPort = address && typeof address === 'object' ? address.port : port;
  targetLogger.info(`[WS] WebSocket-сервер запущен на ws://${host}:${actualPort} (Change Stream users)`);

  async function close() {
    try {
      await changeStream.close();
    } catch (error) {
      targetLogger.warn('[WS] Ошибка закрытия Change Stream', { error: error.message });
    }
    for (const socket of clients) {
      try {
        socket.terminate();
      } catch (error) {
        // ignore
      }
    }
    clients.clear();
    await new Promise((resolve) => {
      wss.close(() => resolve());
    });
  }

  return {
    wss,
    changeStream,
    clients,
    port: actualPort,
    host,
    broadcast,
    close,
  };
}

module.exports = {
  WS_GROUP,
  buildChangeNotification,
  startNotificationServer,
};
