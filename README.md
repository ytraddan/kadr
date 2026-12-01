# Кадр — угадай фильм с другом (версия для Vercel)

## Деплой
1. Установите Vercel CLI: `npm i -g vercel`, затем `vercel login`.
2. В папке проекта выполните `vercel` (создастся проект), затем `vercel --prod`.
3. В панели Vercel откройте проект → Storage (или Marketplace) → добавьте **Upstash Redis** (бесплатный план) и подключите к проекту.
   Переменные `KV_REST_API_URL` и `KV_REST_API_TOKEN` (или `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) добавятся сами.
4. Выполните `vercel --prod` ещё раз, чтобы функция увидела переменные.

Проверка: `https://<ваш-домен>/api/health` должен вернуть `"storage":"redis"`.

## Структура
- `public/` — сайт (HTML, CSS, JS, кадры)
- `api/game.js` — логика комнат, хранение в Redis
- `api/_movies.js` — база из 136 фильмов
