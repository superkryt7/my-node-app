const fs = require('fs');
const path = require('path');

function setupLogger(app) {
  const logFile = path.join(__dirname, 'logs.txt');

  function writeLog(eventName, data) {
    const timestamp = new Date().toISOString();
    let payload = '';

    if (data !== undefined) {
      payload = typeof data === 'object' ? JSON.stringify(data) : String(data);
    }

    const line = `[${timestamp}] ${eventName}: ${payload}\n`;

    fs.appendFile(logFile, line, (err) => {
      if (err) {
        console.error('Не удалось записать лог:', err.message);
      }
    });
  }

  app.on('server:started', (port) => writeLog('server:started', port));
  app.on('server:stopped', () => writeLog('server:stopped'));
  app.on('request:received', (request) =>
    writeLog('request:received', request)
  );
}

module.exports = { setupLogger };
