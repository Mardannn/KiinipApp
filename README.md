# Kiinip

AI-стилист / гардероб-приложение. Проект разделён на два независимых пакета:

```
kiinip-app/
├── backend/      Express-сервер (порт 3001) — API, PostgreSQL, Gemini
│   ├── server.js
│   ├── setup_db.sql
│   └── .env       (GEMINI_API_KEY)
├── frontend/      React (CRA) — интерфейс (порт 3000)
│   ├── src/
│   └── public/
└── package.json   Запускает оба сразу через concurrently
```

## Установка

```bash
npm run install:all
```

Это установит зависимости и в `backend/`, и в `frontend/`.

## База данных

Один раз выполните `backend/setup_db.sql` в вашей PostgreSQL базе `kiinip`
(DataGrip / psql). Скрипт использует `IF NOT EXISTS`, так что его можно
запускать повторно без вреда.

## Запуск (разработка)

Из корня проекта:

```bash
npm start
```

Поднимет одновременно:
- backend на `http://localhost:3001`
- frontend на `http://localhost:3000` (прокси на backend уже настроен в `frontend/package.json`)

Либо можно запускать по отдельности в двух терминалах:

```bash
# терминал 1
cd backend && npm start

# терминал 2
cd frontend && npm start
```

## Продакшн-сборка фронтенда

```bash
npm run build
```

Соберёт `frontend/build/` — статические файлы, готовые к деплою
(например, на Vercel/Netlify), backend разворачивается отдельно
(например, на Render/Railway) как обычный Node-сервис.
