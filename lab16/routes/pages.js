/**
 * HTML-страницы и служебные маршруты (задание 1).
 * /, /about, /contacts, /error, /async-error.
 */

const express = require('express');
const config = require('../config');
const { formatDateTime } = require('../utils/format');

const router = express.Router();

/**
 * Общая обёртка HTML-страницы.
 * @param {string} title
 * @param {string} content
 * @returns {string}
 */
function layout(title, content) {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    :root {
      color-scheme: light dark;
      --accent: #2563eb;
      --bg: #f1f5f9;
      --card: #ffffff;
      --text: #0f172a;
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
      width: min(820px, 100%);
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
      background: rgba(37, 99, 235, 0.08);
    }
    h2 { font-size: 1.1rem; margin: 24px 0 12px; }
    ul { margin: 0; padding-left: 20px; line-height: 1.8; }
    a { color: var(--accent); }
    code {
      padding: 2px 6px;
      border-radius: 6px;
      background: rgba(100, 116, 139, 0.12);
      font-size: 0.95em;
    }
  </style>
</head>
<body>
  <main>${content}</main>
</body>
</html>`;
}

// GET / — главная страница.
router.get('/', (req, res) => {
  const now = formatDateTime(new Date());

  res.type('html').send(
    layout(
      'Лабораторная работа №16',
      `
    <h1>Лабораторная работа №16</h1>
    <p class="subtitle">
      Исследование методов создания простого сервера
      с использованием фреймворка Express.js
    </p>

    <dl>
      <dt>Студент</dt>
      <dd>${config.student.fullName}</dd>
      <dt>Группа студента</dt>
      <dd>${config.student.group}</dd>
      <dt>Учебная группа</dt>
      <dd>${config.baseGroup}</dd>
      <dt>Дата и время</dt>
      <dd>${now}</dd>
    </dl>

    <p class="greeting">
      Добро пожаловать! Сервер успешно работает на Express.js.
    </p>

    <h2>Список доступных маршрутов</h2>
    <ul>
      <li><code>GET /</code> — главная страница</li>
      <li><code>GET /about</code> — информация о разработчике</li>
      <li><code>GET /contacts</code> — контактная информация</li>
      <li><code>GET /api/books</code> — книги с фильтрами, сортировкой и пагинацией</li>
      <li><code>GET /api/books/:id</code> — книга с отзывами</li>
      <li><code>GET /api/books/search?author=</code> — поиск по автору</li>
      <li><code>GET /api/books/stats</code> — статистика библиотеки</li>
      <li><code>GET /api/books/available</code> — доступные книги</li>
      <li><code>GET /api/books/recommendations?genre=</code> — рекомендации</li>
      <li><code>GET /api/books/export?format=csv|json</code> — экспорт книг</li>
      <li><code>POST /api/books/import</code> — импорт книг из CSV</li>
      <li><code>POST /auth/register</code>, <code>POST /auth/login</code> — аутентификация</li>
      <li><code>GET /api-docs</code> — интерактивная документация Swagger</li>
      <li><code>GET /error</code>, <code>GET /async-error</code> — проверка обработчика ошибок</li>
    </ul>
    `
    )
  );
});

// GET /about — информация о разработчике.
router.get('/about', (req, res) => {
  res.type('html').send(
    layout(
      'О разработчике — ЛР16',
      `
    <h1>О разработчике</h1>
    <p class="subtitle">Страница /about</p>

    <dl>
      <dt>ФИО</dt>
      <dd>${config.student.fullName}</dd>
      <dt>Группа</dt>
      <dd>${config.student.group}</dd>
      <dt>Вариант</dt>
      <dd>${config.student.variant}</dd>
      <dt>Учебное заведение</dt>
      <dd>${config.student.university}</dd>
      <dt>Факультет</dt>
      <dd>${config.student.faculty}</dd>
      <dt>Лабораторная работа</dt>
      <dd>№16 — Express.js</dd>
    </dl>

    <p class="greeting">
      Проект выполнен в рамках изучения Node.js и фреймворка Express.js.
      Сервер реализует REST API библиотеки с JWT-аутентификацией,
      валидацией, кэшированием и документацией Swagger.
    </p>

    <p><a href="/">← На главную</a></p>
    `
    )
  );
});

// GET /contacts — контактная информация.
router.get('/contacts', (req, res) => {
  res.type('html').send(
    layout(
      'Контакты — ЛР16',
      `
    <h1>Контакты</h1>
    <p class="subtitle">Страница /contacts</p>

    <dl>
      <dt>Email</dt>
      <dd><a href="mailto:vlad.suprinovich@example.com">vlad.suprinovich@example.com</a></dd>
      <dt>Telegram</dt>
      <dd><a href="https://t.me/superkryt7">@superkryt7</a></dd>
      <dt>GitHub</dt>
      <dd><a href="https://github.com/superkryt7">github.com/superkryt7</a></dd>
      <dt>Группа</dt>
      <dd>${config.student.group}</dd>
    </dl>

    <p class="greeting">
      По вопросам работы сервера и лабораторной работы обращайтесь
      по указанным контактам.
    </p>

    <p><a href="/">← На главную</a></p>
    `
    )
  );
});

// GET /error — синхронная ошибка.
router.get('/error', () => {
  throw new Error('Тестовая синхронная ошибка');
});

// GET /async-error — асинхронная ошибка.
router.get('/async-error', async () => {
  await new Promise((resolve) => setTimeout(resolve, 10));
  throw new Error('Тестовая асинхронная ошибка');
});

module.exports = router;
