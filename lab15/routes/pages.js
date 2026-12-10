/**
 * Страницы и служебные маршруты: главная страница, /protected, /error.
 */

const Router = require('@koa/router');
const config = require('../config');
const auth = require('../middleware/auth');
const { formatDateTime } = require('../utils/format');

const router = new Router();

/**
 * Главная страница с информацией о лабораторной работе.
 */
router.get('/', (ctx) => {
  const now = formatDateTime(new Date());

  ctx.set('Content-Type', 'text/html; charset=utf-8');
  ctx.body = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Лабораторная работа №15</title>
  <style>
    :root {
      color-scheme: light dark;
      --accent: #3b82f6;
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #1e293b;
      --muted: #64748b;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      background: linear-gradient(135deg, #dbeafe, var(--bg));
      color: var(--text);
    }
    main {
      width: min(760px, 100%);
      background: var(--card);
      border-radius: 20px;
      padding: 40px;
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.15);
    }
    h1 { margin: 0 0 8px; font-size: 2rem; }
    .subtitle { margin: 0 0 28px; color: var(--muted); }
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 10px 20px;
      margin: 0 0 24px;
    }
    dt { color: var(--muted); }
    dd { margin: 0; font-weight: 600; }
    .greeting {
      margin: 0 0 28px;
      padding: 16px 20px;
      border-left: 4px solid var(--accent);
      border-radius: 8px;
      background: rgba(59, 130, 246, 0.08);
    }
    h2 { font-size: 1.1rem; margin: 0 0 12px; }
    ul { margin: 0; padding-left: 20px; line-height: 1.8; }
    code {
      padding: 2px 6px;
      border-radius: 6px;
      background: rgba(100, 116, 139, 0.12);
      font-size: 0.95em;
    }
  </style>
</head>
<body>
  <main>
    <h1>Лабораторная работа №15</h1>
    <p class="subtitle">
      Исследование методов создания простого сервера
      с использованием фреймворка Koa.js
    </p>

    <dl>
      <dt>Студент</dt>
      <dd>${config.student.fullName}</dd>
      <dt>Группа</dt>
      <dd>${config.student.group}</dd>
      <dt>Учебная группа API</dt>
      <dd>${config.baseGroup}</dd>
      <dt>Дата и время</dt>
      <dd>${now}</dd>
    </dl>

    <p class="greeting">
      Добро пожаловать! Сервер успешно работает на Koa.js.
    </p>

    <h2>Доступные маршруты</h2>
    <ul>
      <li><code>GET /api/users</code> — список пользователей</li>
      <li><code>POST /api/users</code> — создание пользователя</li>
      <li><code>PUT /api/users/:id</code> — обновление пользователя</li>
      <li><code>DELETE /api/users/:id</code> — удаление пользователя</li>
      <li><code>GET /students</code> — студенты с пагинацией и фильтрами</li>
      <li><code>GET /students/:id</code> — один студент</li>
      <li><code>GET /students/groups</code> — статистика по группам</li>
      <li><code>GET /protected</code> — маршрут с авторизацией</li>
      <li><code>GET /error</code> — проверка обработчика ошибок</li>
    </ul>
  </main>
</body>
</html>`;
});

/**
 * Защищённый маршрут: доступен только с заголовком Authorization.
 */
router.get('/protected', auth, (ctx) => {
  ctx.body = {
    message: 'Доступ разрешён',
    student: config.student.fullName,
    authorization: ctx.state.authorization,
  };
});

/**
 * Маршрут для проверки middleware обработки ошибок.
 */
router.get('/error', () => {
  throw new Error('Тестовая ошибка для проверки обработчика');
});

module.exports = router;
