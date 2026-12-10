/**
 * Конфигурация приложения ЛР16.
 * Значения можно переопределить переменными окружения.
 */
module.exports = {
  port: Number(process.env.PORT) || 3000,

  student: {
    fullName: 'Супринович Владислав Вадимович',
    group: '478',
    variant: 18,
    university: 'БГУИР',
    faculty: 'Факультет компьютерных систем и сетей',
  },

  // Базовая группа из методички: от неё генерируются данные библиотеки.
  baseGroup: 'ББМО-01-23',

  // Количество автоматически генерируемых книг (задание 5).
  bookCount: Number(process.env.BOOK_COUNT) || 100,

  // Строгий режим: если true, JWT требуется и для GET-запросов /api/books.
  // По умолчанию GET открыты, чтобы задания 2-4 можно было проверять без токена.
  strictAuth: process.env.STRICT_AUTH === 'true',

  jwt: {
    secret: process.env.JWT_SECRET || 'lab16-library-secret-key',
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
  },

  rateLimit: {
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
    max: Number(process.env.RATE_LIMIT_MAX) || 100,
  },

  cache: {
    ttlMs: Number(process.env.CACHE_TTL_MS) || 5 * 60_000,
  },

  // Демонстрационные учётные записи, создаются при старте.
  demoUsers: [
    {
      email: 'admin@library.local',
      password: 'admin123',
      name: 'Администратор библиотеки',
      role: 'admin',
    },
    {
      email: 'reader@library.local',
      password: 'reader123',
      name: 'Читатель Библиотекин',
      role: 'reader',
    },
  ],
};
