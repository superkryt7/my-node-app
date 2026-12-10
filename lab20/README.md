# Лабораторная работа №20. Исследование методов управления маршрутами с использованием объекта HTTP Request

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Учебная группа:** ББМО-01-23
**Вариант:** 18

## Цель работы

Сформировать умение анализировать методы управления маршрутами с
использованием объекта HTTP Request: читать метод, URL, заголовки и тело
запроса, строить маршрутизацию и REST API без фреймворков, а также
реализовать полноценный HTTP/HTTPS-сервер с middleware, статикой,
кэшированием, стримингом и метриками на чистом модуле `http`.

## Структура

```
lab20/
├── lib/common.js               # группа, время, MIME, чтение тела, ответы
├── public/                     # статика для задания 5
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── data.json
├── secret.txt                  # файл вне public для проверки path traversal
├── task1/http-server.js        # задание 1: простой HTTP-сервер
├── task2/headers-server.js     # задание 2: чтение и установка заголовков
├── task3/body-server.js        # задание 3: чтение тела запроса
├── task4/rest-server.js        # задание 4: маршрутизация и REST API
├── task5/
│   ├── http-advanced.js        # задание 5: middleware, статика, HTTPS, метрики
│   └── certs/                  # самоподписанный сертификат для HTTPS
├── tests/                      # автотесты (node:test)
└── screenshots/                # скриншоты выполнения
```

Внешние зависимости не требуются — используются только встроенные модули
`http`, `https`, `fs`, `path`, `crypto` и стандартная библиотека Node.js.

## Задание 1. Простой HTTP-сервер на чистом модуле http

Файл `lab20/task1/http-server.js`. Сервер слушает порт `3000` и отдаёт
HTML-страницы; все запросы записываются в журнал с методом, URL, временем
и статусом.

```bash
node lab20/task1/http-server.js
node lab20/task1/http-server.js --port 3000 --log lab20/task1/access.log
```

| Маршрут | Ответ |
|---|---|
| `GET /` | HTML с номером группы `ББМО-01-23`, методом и URL |
| `GET /about` | HTML с информацией о студенте |
| `GET /health` | JSON `{ "status": "ok", "group": "ББМО-01-23" }` |
| остальные | `404` с HTML-страницей |
| не GET/HEAD | `405` с заголовком `Allow` |

Пример журнала:

```
[2026-12-10 12:23:47] GET /health 200
[2026-12-10 12:23:50] GET / 200
[2026-12-10 12:23:55] GET /about 200
[2026-12-10 12:23:59] GET /unknown 404
```

## Задание 2. Работа с HTTP-заголовками

Файл `lab20/task2/headers-server.js`. Показывает, что все входящие заголовки
доступны через `request.headers`, а ключи автоматически приводятся к нижнему
регистру.

```bash
node lab20/task2/headers-server.js
curl http://localhost:3000/headers
curl -H "User-Agent: Lab20-Student/1.0" http://localhost:3000/headers
curl -i http://localhost:3000/headers/set
curl http://localhost:3000/headers/check
curl -I http://localhost:3000/headers/set
```

| Маршрут | Назначение |
|---|---|
| `GET /headers` | JSON со всеми заголовками, `method`, `url`, `httpVersion` |
| `GET /headers/set` | устанавливает `Content-Type`, `X-Powered-By`, `X-Group`, `Cache-Control`; `X-Remove-Me` удаляется через `removeHeader()` |
| `GET /headers/check` | `hasHeader()` / `getHeader()` для `Content-Type`, `X-Group`, `X-Unknown` |

Дополнительно демонстрируются `response.setHeader()`,
`response.getHeader()`, `response.hasHeader()` и `response.removeHeader()`.

## Задание 3. Чтение тела запроса

Файл `lab20/task3/body-server.js`. Тело запроса — `Readable Stream`,
поэтому данные собираются через события `data`, `end` и `error`.

```bash
node lab20/task3/body-server.js
curl -X POST http://localhost:3000/echo -H "Content-Type: application/json" --data-binary @body.json
curl -X POST http://localhost:3000/echo -H "Content-Type: text/plain" -d "Hello, world!"
curl -X POST http://localhost:3000/form -d "name=Иван&group=ББМО-01-23"
```

Поддерживаются `application/json`, `application/x-www-form-urlencoded`,
`text/plain` и `application/octet-stream`. Для JSON добавляется поле
`"group": "ББМО-01-23"`. Размер тела ограничен 1 МБ: при превышении сервер
отвечает `413 Payload Too Large`. В журнал пишется размер тела
(`body=13 B`, `body>=1.00 MB`).

## Задание 4. Маршрутизация и REST API

Файл `lab20/task4/rest-server.js`. Маршруты описаны таблицей
`{ method, pattern, handler }`; параметры пути извлекаются регулярными
выражениями, query-параметры — через `URLSearchParams`.

```bash
node lab20/task4/rest-server.js
curl http://localhost:3000/api/students
curl "http://localhost:3000/api/students?group=ББМО-01-23"
curl http://localhost:3000/api/students/1
```

| Метод и путь | Действие |
|---|---|
| `GET /api/students` | список студентов, фильтры `group`, `limit`, `offset` |
| `GET /api/students/:id` | один студент или `404` |
| `POST /api/students` | создание, ответ `201` и заголовок `Location` |
| `PUT /api/students/:id` | обновление |
| `DELETE /api/students/:id` | удаление |
| `GET /search?q=...&limit=...` | поиск по имени |
| `GET /users/:userId/posts/:postId` | несколько параметров пути |

Если путь существует, но метод не поддерживается, сервер отвечает `405`
и перечисляет допустимые методы в заголовке `Allow`. Журнал содержит
префикс группы: `[ББМО-01-23] GET /api/students 200`.

## Задание 5. HTTP/HTTPS-сервер с middleware, статикой и метриками

Файл `lab20/task5/http-advanced.js`. Реализованы:

- **middleware** — массив функций `(req, res, next)`; цепочка
  `timer → metrics → group → trace → cache → static → router`,
  ошибки перехватываются и превращаются в `500`;
- **статика** — `GET /static/*` из `lab20/public`, MIME по расширению,
  `ETag`, `Last-Modified`, ответ `304`, защита от path traversal;
- **кэширование** — in-memory кэш GET-ответов на 60 секунд,
  `Cache-Control: max-age=60`, инвалидация при `POST /api/data`;
- **HTTPS** — самоподписанный сертификат из `task5/certs`, порт `3443`;
- **стриминг** — `GET /stream` отдаёт сгенерированный файл 4 МБ через
  `fs.createReadStream().pipe(res)`;
- **метрики** — `GET /metrics`: группа, всего запросов, по методам,
  по статусам, объём стриминга, uptime, статистика кэша;
- **обработка ошибок** — `server.on('error')`, `clientError`, корректное
  завершение по `SIGINT`/`SIGTERM`.

```bash
node lab20/task5/http-advanced.js
node lab20/task5/http-advanced.js --port 3000 --https-port 3443
node lab20/task5/http-advanced.js --no-https
```

| Маршрут | Ответ |
|---|---|
| `GET /` | HTML-страница, для HTTPS — `=== HTTPS работает! ===` |
| `GET /static/*` | статический файл с `ETag` и `304` |
| `GET /stream` | поток файла `big-file.txt` |
| `GET /api/data` | данные с кэшем на 60 секунд |
| `POST /api/data` | изменение данных и инвалидация кэша |
| `GET /middleware` | список middleware |
| `GET /metrics` | JSON с метриками |
| `GET /health` | проверка живости |
| `GET /api/boom` | демонстрационная ошибка для middleware |

Все ответы содержат заголовки `X-Group: ББМО-01-23` и `X-Protocol`.
Проверка кэширования:

```bash
curl -I http://localhost:3000/static/style.css          # 200 + ETag
curl -I -H 'If-None-Match: "<etag>"' ...                # 304 Not Modified
```

Защита от path traversal:

```bash
curl --path-as-is http://localhost:3000/static/../secret.txt   # 403
```

Файл `big-file.txt` создаётся автоматически при запуске и не хранится
в репозитории.

## Скриншоты

Выполнение команд в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод.

| Файл | Что показывает |
|---|---|
| `screenshots/01-structure.png` | Структура проекта `lab20` |
| `screenshots/02-task1-server.png` | Задание 1: запуск сервера |
| `screenshots/03-task1-root.png` | Задание 1: запрос `GET /` |
| `screenshots/04-task1-about.png` | Задание 1: запрос `GET /about` |
| `screenshots/05-task1-unknown.png` | Задание 1: запрос `GET /unknown` (404) |
| `screenshots/06-task1-logs.png` | Задание 1: журнал сервера |
| `screenshots/07-task2-headers.png` | Задание 2: все заголовки запроса |
| `screenshots/08-task2-headers-ua.png` | Задание 2: кастомный `User-Agent` |
| `screenshots/09-task2-set.png` | Задание 2: установленные заголовки |
| `screenshots/10-task2-check.png` | Задание 2: проверка наличия заголовков |
| `screenshots/11-task2-curl-i.png` | Задание 2: проверка через `curl -I` |
| `screenshots/12-task3-echo-json.png` | Задание 3: `POST /echo` с JSON |
| `screenshots/13-task3-echo-text.png` | Задание 3: `POST /echo` с `text/plain` |
| `screenshots/14-task3-form.png` | Задание 3: `POST /form` |
| `screenshots/15-task3-413.png` | Задание 3: ошибка 413 при превышении 1 МБ |
| `screenshots/16-task3-logs.png` | Задание 3: журнал с размером тела |
| `screenshots/17-task4-list.png` | Задание 4: `GET /api/students` |
| `screenshots/18-task4-filter.png` | Задание 4: фильтрация по группе |
| `screenshots/19-task4-one.png` | Задание 4: `GET /api/students/1` |
| `screenshots/20-task4-create.png` | Задание 4: `POST /api/students` |
| `screenshots/21-task4-update.png` | Задание 4: `PUT /api/students/1` |
| `screenshots/22-task4-delete.png` | Задание 4: `DELETE /api/students/4` |
| `screenshots/23-task4-405.png` | Задание 4: 405 при методе `PATCH` |
| `screenshots/24-task4-logs.png` | Задание 4: журнал с префиксом группы |
| `screenshots/25-task5-middleware.png` | Задание 5: цепочка middleware в заголовках |
| `screenshots/26-task5-middleware-list.png` | Задание 5: список middleware |
| `screenshots/27-task5-static.png` | Задание 5: отдача статики |
| `screenshots/28-task5-cache.png` | Задание 5: кэширование `200 → 304` |
| `screenshots/29-task5-traversal.png` | Задание 5: защита от path traversal |
| `screenshots/30-task5-https.png` | Задание 5: HTTPS-запрос |
| `screenshots/31-task5-stream.png` | Задание 5: стриминг большого файла |
| `screenshots/32-task5-metrics.png` | Задание 5: метрики сервера |
| `screenshots/33-task5-logs.png` | Задание 5: журнал запросов |
| `screenshots/34-task5-shutdown.png` | Задание 5: корректное завершение по `Ctrl+C` |
| `screenshots/35-tests.png` | Автотесты: 61 пройден, 0 провалено |


Все скриншоты получены в реальной консоли PowerShell на Windows 11 и встроены в отчёт.

#### 01. Структура проекта `lab20`

![Структура проекта `lab20`](screenshots/01-structure.png)

#### 02. Задание 1: запуск сервера

![Задание 1: запуск сервера](screenshots/02-task1-server.png)

#### 03. Задание 1: запрос `GET /`

![Задание 1: запрос `GET /`](screenshots/03-task1-root.png)

#### 04. Задание 1: запрос `GET /about`

![Задание 1: запрос `GET /about`](screenshots/04-task1-about.png)

#### 05. Задание 1: запрос `GET /unknown` (404)

![Задание 1: запрос `GET /unknown` (404)](screenshots/05-task1-unknown.png)

#### 06. Задание 1: журнал сервера

![Задание 1: журнал сервера](screenshots/06-task1-logs.png)

#### 07. Задание 2: все заголовки запроса

![Задание 2: все заголовки запроса](screenshots/07-task2-headers.png)

#### 08. Задание 2: кастомный `User-Agent`

![Задание 2: кастомный `User-Agent`](screenshots/08-task2-headers-ua.png)

#### 09. Задание 2: установленные заголовки

![Задание 2: установленные заголовки](screenshots/09-task2-set.png)

#### 10. Задание 2: проверка наличия заголовков

![Задание 2: проверка наличия заголовков](screenshots/10-task2-check.png)

#### 11. Задание 2: проверка через `curl -I`

![Задание 2: проверка через `curl -I`](screenshots/11-task2-curl-i.png)

#### 12. Задание 3: `POST /echo` с JSON

![Задание 3: `POST /echo` с JSON](screenshots/12-task3-echo-json.png)

#### 13. Задание 3: `POST /echo` с `text/plain`

![Задание 3: `POST /echo` с `text/plain`](screenshots/13-task3-echo-text.png)

#### 14. Задание 3: `POST /form`

![Задание 3: `POST /form`](screenshots/14-task3-form.png)

#### 15. Задание 3: ошибка 413 при превышении 1 МБ

![Задание 3: ошибка 413 при превышении 1 МБ](screenshots/15-task3-413.png)

#### 16. Задание 3: журнал с размером тела

![Задание 3: журнал с размером тела](screenshots/16-task3-logs.png)

#### 17. Задание 4: `GET /api/students`

![Задание 4: `GET /api/students`](screenshots/17-task4-list.png)

#### 18. Задание 4: фильтрация по группе

![Задание 4: фильтрация по группе](screenshots/18-task4-filter.png)

#### 19. Задание 4: `GET /api/students/1`

![Задание 4: `GET /api/students/1`](screenshots/19-task4-one.png)

#### 20. Задание 4: `POST /api/students`

![Задание 4: `POST /api/students`](screenshots/20-task4-create.png)

#### 21. Задание 4: `PUT /api/students/1`

![Задание 4: `PUT /api/students/1`](screenshots/21-task4-update.png)

#### 22. Задание 4: `DELETE /api/students/4`

![Задание 4: `DELETE /api/students/4`](screenshots/22-task4-delete.png)

#### 23. Задание 4: 405 при методе `PATCH`

![Задание 4: 405 при методе `PATCH`](screenshots/23-task4-405.png)

#### 24. Задание 4: журнал с префиксом группы

![Задание 4: журнал с префиксом группы](screenshots/24-task4-logs.png)

#### 25. Задание 5: цепочка middleware в заголовках

![Задание 5: цепочка middleware в заголовках](screenshots/25-task5-middleware.png)

#### 26. Задание 5: список middleware

![Задание 5: список middleware](screenshots/26-task5-middleware-list.png)

#### 27. Задание 5: отдача статики

![Задание 5: отдача статики](screenshots/27-task5-static.png)

#### 28. Задание 5: кэширование `200 → 304`

![Задание 5: кэширование `200 → 304`](screenshots/28-task5-cache.png)

#### 29. Задание 5: защита от path traversal

![Задание 5: защита от path traversal](screenshots/29-task5-traversal.png)

#### 30. Задание 5: HTTPS-запрос

![Задание 5: HTTPS-запрос](screenshots/30-task5-https.png)

#### 31. Задание 5: стриминг большого файла

![Задание 5: стриминг большого файла](screenshots/31-task5-stream.png)

#### 32. Задание 5: метрики сервера

![Задание 5: метрики сервера](screenshots/32-task5-metrics.png)

#### 33. Задание 5: журнал запросов

![Задание 5: журнал запросов](screenshots/33-task5-logs.png)

#### 34. Задание 5: корректное завершение по `Ctrl+C`

![Задание 5: корректное завершение по `Ctrl+C`](screenshots/34-task5-shutdown.png)

#### 35. Автотесты: 61 пройден, 0 провалено

![Автотесты: 61 пройден, 0 провалено](screenshots/35-tests.png)

<!-- screenshots-gallery -->

## Тестирование

```bash
npm run lab20:test
```

Проверяются:

- общие функции: время, склонения, размеры, MIME, разбор URL, чтение тела;
- задание 1: `/`, `/about`, `404`, `405`, журнал запросов;
- задание 2: чтение заголовков, нижний регистр ключей, установка и удаление
  заголовков, `HEAD`;
- задание 3: JSON, `text/plain`, form-urlencoded, бинарные данные,
  некорректный JSON, `413` при превышении 1 МБ, размер тела в журнале;
- задание 4: CRUD, фильтрация, поиск, параметры пути, `404`, `405`;
- задание 5: middleware, статика, `ETag`/`If-Modified-Since` → `304`,
  path traversal → `403`, кэш `MISS`/`HIT` и инвалидация, метрики,
  стриминг, HTTPS, обработка ошибок.

## Итоговые проверки

| Проверка | Команда |
|---|---|
| Сервер задания 1 | `node lab20/task1/http-server.js` |
| Заголовки | `node lab20/task2/headers-server.js` |
| Тело запроса | `node lab20/task3/body-server.js` |
| REST API | `node lab20/task4/rest-server.js` |
| Полный сервер | `node lab20/task5/http-advanced.js` |
| HTTPS | `curl -k https://localhost:3443/` |
| Кэш | `curl -I http://localhost:3000/static/style.css` |
| Метрики | `curl http://localhost:3000/metrics` |
| Тесты | `npm run lab20:test` |

## Примечания

- HTTP-серверы по умолчанию используют порт `3000`, HTTPS — `3443`.
  Порт можно изменить флагами `--port` и `--https-port`.
- Сертификат в `lab20/task5/certs` самоподписанный, поэтому `curl`
  запускается с флагом `-k`. Сертификат создан командой
  `openssl req -x509 -newkey rsa:2048 -nodes -keyout localhost-key.pem -out localhost-cert.pem -days 365 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"`.
- Значения в скриншотах получены на реальной машине с Windows 11;
  счётчики метрик и кэша зависят от количества выполненных запросов.
- `lab20/task5/big-file.txt` и файлы `access.log` генерируются при работе
  и исключены из репозитория через `.gitignore`.
- Внешние пакеты не используются, поэтому `npm install` нужен только для
  зависимостей предыдущих лабораторных работ.
