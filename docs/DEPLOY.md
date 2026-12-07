# Putting HOMIverse online

You need a hosting account and about 20 minutes. The example uses Render because the project contains its setup file. Any service that runs Node.js 22 or Docker with WebSockets and PostgreSQL works.

## Render, step by step

1. Create a free account at https://github.com and upload this folder as a new **private** repository (without `node_modules` and `data`).
2. Create an account at https://render.com and connect it to GitHub.
3. Click **New > Blueprint**, choose the repository and confirm. Render reads `render.yaml` and creates the website and its database.
4. Fill in `OPERATOR_NAME` and `OPERATOR_CONTACT`. They appear on the privacy page.
5. After a few minutes you get an address ending in `.onrender.com`. Open it and host a game.
6. Your administrator code is in the dashboard under **Environment > ADMIN_CODE**. Open `/admin` on your address.

**Free or paid?** Free is good for trying it out. The free website falls asleep after 15 minutes without visitors and needs about a minute to wake up, it can be restarted at any time (which ends running games), and the free database is deleted after 30 days. For lessons, choose a paid plan for both the website and the database.

## Your own domain

Render: website > **Settings > Custom Domains**, add the domain and copy the shown DNS records to your domain provider. Then set `PUBLIC_URL` to `https://your-domain`, so the QR code uses it. The certificate for https is created automatically.

## Your own server with Docker

```
docker build -t homiverse .
docker run -d --restart unless-stopped -p 3000:3000 --env-file .env -v homiverse-data:/app/data homiverse
```

Copy `.env.example` to `.env` first. Put a reverse proxy with https in front (Caddy, nginx) that also passes WebSockets.

## Size

- One server process holds all rooms in memory, so run exactly **one instance**. Do not turn on automatic scaling.
- With external PostgreSQL the server used about 145 MB of memory for 150 players in the load test. With the built-in database it needs about 950 MB, so use the built-in one only on a laptop or a bigger server.
- A restart or a new version ends running games. Update outside lessons.

## Backups

- Paid hosting databases include backups; check that they are on. Free Render databases have none.
- Manual copy: `pg_dump "$DATABASE_URL" > homiverse.sql`, restore into an empty database with `psql "$DATABASE_URL" < homiverse.sql`. Weekly is enough, plus after adding many quizzes. Try a restore once.
- Laptop version: close HOMIverse and copy the `data` folder.

## Watching for errors

- The server writes one JSON line per event. Search the hosting log for `"level":"error"`.
- `GET /api/health` answers `{"ok":true}` when the website and the database work. Point a free uptime monitor at it on a paid plan.
- Set `ERROR_WEBHOOK_URL` to receive errors in a chat channel.

## Settings

All settings are explained in `.env.example`. Change the administrator code with `npm run admin-code`, put the result into `ADMIN_CODE_HASH` and restart. `TRUST_PROXY` is the number of proxies in front of the app; a wrong value only makes the limits against attackers less exact.
