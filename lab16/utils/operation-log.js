/**
 * Логирование операций с книгами в файл (задание 4).
 * Файл: lab16/logs/operations.log
 */

const fs = require('node:fs');
const path = require('node:path');
const { formatDateTime } = require('./format');

const logDir = path.join(__dirname, '..', 'logs');
const logFile = path.join(logDir, 'operations.log');

/**
 * Записывает строку в лог операций.
 * @param {string} action - например, CREATE_BOOK
 * @param {Object} [details] - дополнительные сведения
 * @param {string} [user] - email пользователя
 */
function logOperation(action, details = {}, user = 'anonymous') {
  fs.mkdirSync(logDir, { recursive: true });

  const payload = Object.keys(details).length > 0
    ? ` ${JSON.stringify(details)}`
    : '';
  const line = `[${formatDateTime(new Date())}] ${user} ${action}${payload}\n`;

  fs.appendFileSync(logFile, line, 'utf8');
}

/**
 * Возвращает путь к файлу лога (для тестов и документации).
 * @returns {string}
 */
function getLogFile() {
  return logFile;
}

module.exports = { logOperation, getLogFile };
