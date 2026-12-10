/**
 * Точка входа: запуск Express-сервера на порту 3000.
 */

const app = require('./app');
const config = require('./config');

const server = app.listen(config.port, () => {
  console.log(`Сервер запущен на http://localhost:${config.port}`);
  console.log(`Студент: ${config.student.fullName}`);
  console.log(`Группа: ${config.student.group}`);
  console.log(`Учебная группа: ${config.baseGroup}`);
  console.log(`Сгенерировано книг: ${config.bookCount}`);
  console.log('Документация API: http://localhost:' + config.port + '/api-docs');
  console.log('Демо-доступ: admin@library.local / admin123');
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Порт ${config.port} уже занят`);
  } else {
    console.error('Ошибка сервера:', error.message);
  }

  process.exitCode = 1;
});
