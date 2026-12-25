import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { Server, type Socket } from 'socket.io';
import { Auth } from './auth.ts';
import { deleteTopic, getQuestions, getQuiz, Invalid, listQuizzes, listTopics, saveQuiz, saveTopic, stats } from './content.ts';
import type { Db } from './db.ts';
import { migrate, seed } from './db.ts';
import { Limiter } from './limit.ts';
import { log } from './log.ts';
import { practiceTopics } from './practice.ts';
import { Rooms } from './rooms.ts';
import { MODES } from '../shared/modes.ts';

const lan = () => Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address)
  .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')))[0] ?? null;

/** Games in this version. The database may still hold a row for a removed game (Zombie Outbreak, 2.6 to 2.7), so an older checkpoint keeps working. */
const LIVE: string[] = MODES.map((m) => m.id);

export async function createApp(db: Db, opt: { timeScale?: number; webDir?: string } = {}) {
  await migrate(db); await seed(db);
  const auth = new Auth(db), firstCode = await auth.init();
  const app = express(), http = createServer(app);
  const hops = Number(process.env.TRUST_PROXY ?? 0);
  app.set('trust proxy', hops); app.disable('x-powered-by');
  const secureSite = process.env.PUBLIC_URL?.startsWith('https://') ?? false;
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], fontSrc: ["'self'"], connectSrc: ["'self'", 'ws:', 'wss:'], mediaSrc: ["'self'", 'blob:'],
      objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"], ...(secureSite ? { upgradeInsecureRequests: [] } : {}),
    } },
    strictTransportSecurity: secureSite, crossOriginOpenerPolicy: secureSite, originAgentCluster: secureSite,
  }));
  app.use((_q, r, n) => { r.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()'); n(); });
  app.use((q, r, n) => (secureSite && hops && !q.secure && q.path !== '/api/health' ? r.redirect(308, process.env.PUBLIC_URL!.replace(/\/$/, '') + q.originalUrl) : n()));

  const api = express.Router(), limit = new Limiter(1500, 60_000);
  api.use((q, r, n) => (limit.allow(q.ip ?? '') ? n() : void r.status(429).json({ error: 'slow_down' })));
  api.use(express.json({ limit: '2mb' }));
  api.use((_q, r, n) => { r.setHeader('Cache-Control', 'no-store'); n(); });
  // browsers send Origin with every changing request; other websites are refused
  api.use((q, r, n) => {
    if (q.method === 'GET') return n();
    const o = q.headers.origin;
    if (o && !sameHost(o, q.headers.host)) return void r.status(403).json({ error: 'forbidden' });
    if (!q.is('application/json') && q.headers['content-length'] && q.headers['content-length'] !== '0') return void r.status(415).json({ error: 'bad_request' });
    n();
  });
  api.get('/health', async (_q, r) => { await db.query('SELECT 1'); r.json({ ok: true }); });
  api.get('/info', (q, r) => { const local = /^(localhost|127\.|\[::1\])/.test(q.headers.host ?? ''), ip = lan(); r.json({ joinOrigin: process.env.PUBLIC_URL?.replace(/\/$/, '') || (local && ip ? `http://${ip}:${(q.headers.host ?? '').split(':').pop()}` : null), operator: process.env.OPERATOR_NAME ?? null, contact: process.env.OPERATOR_CONTACT ?? null }); });
  api.get('/library', async (_q, r) => {
    const [subjects, topics, quizzes] = await Promise.all([db.query(`SELECT * FROM subjects ORDER BY id`), listTopics(db), listQuizzes(db)]);
    r.json({ subjects: subjects.rows, topics, quizzes });
  });
  const practice = practiceTopics();
  api.get('/practice', (_q, r) => { r.json(practice); });
  api.get('/modes', async (_q, r) => { r.json((await db.query<{ id: string; enabled: boolean }>(`SELECT id, enabled FROM modes`)).rows.filter((m) => LIVE.includes(m.id))); });

  const a = express.Router();
  a.post('/login', auth.login);
  a.post('/logout', auth.logout);
  a.use(auth.guard);
  const id = (q: Request) => { const n = Number(q.params.id); if (!Number.isInteger(n) || n < 1 || n > 2 ** 31 - 1) throw new Invalid('not_found'); return n; };
  a.get('/me', (_q, r) => { r.json({ ok: true }); });
  a.get('/library', async (_q, r) => { const [s, t, z] = await Promise.all([db.query(`SELECT * FROM subjects ORDER BY id`), listTopics(db), listQuizzes(db, true)]); r.json({ subjects: s.rows, topics: t, quizzes: z }); });
  a.get('/quizzes/:id', async (q, r) => { const z = await getQuiz(db, id(q)); if (!z) throw new Invalid('not_found'); r.json({ ...z, questions: await getQuestions(db, z.id) }); });
  a.post('/quizzes', async (q, r) => { r.status(201).json({ id: await saveQuiz(db, null, q.body) }); });
  a.put('/quizzes/:id', async (q, r) => { r.json({ id: await saveQuiz(db, id(q), q.body) }); });
  a.patch('/quizzes/:id', async (q, r) => {
    const z = await getQuiz(db, id(q)); if (!z) throw new Invalid('not_found');
    if (typeof q.body?.published !== 'boolean') throw new Invalid('bad_request');
    if (q.body.published && !z.questionCount) throw new Invalid('publish_empty');
    await db.query(`UPDATE quizzes SET published = $1, updated_at = now() WHERE id = $2`, [q.body.published, z.id]); r.json({ ok: true });
  });
  a.delete('/quizzes/:id', async (q, r) => { if (!(await db.query(`DELETE FROM quizzes WHERE id = $1 RETURNING id`, [id(q)])).rows.length) throw new Invalid('not_found'); r.json({ ok: true }); });
  a.post('/topics', async (q, r) => { r.status(201).json({ id: await saveTopic(db, null, q.body) }); });
  a.put('/topics/:id', async (q, r) => { r.json({ id: await saveTopic(db, id(q), q.body) }); });
  a.delete('/topics/:id', async (q, r) => { await deleteTopic(db, id(q)); r.json({ ok: true }); });
  a.put('/modes/:mode', async (q, r) => {
    if (!LIVE.includes(q.params.mode)) throw new Invalid('not_found');
    if (typeof q.body?.enabled !== 'boolean') throw new Invalid('bad_request');
    if (!q.body.enabled && !(await db.query(`SELECT 1 FROM modes WHERE enabled AND id <> $1 AND id = ANY($2)`, [q.params.mode, LIVE])).rows.length) throw new Invalid('last_mode');
    if (!(await db.query(`UPDATE modes SET enabled=$1 WHERE id=$2 RETURNING id`, [q.body.enabled, q.params.mode])).rows.length) throw new Invalid('not_found');
    r.json({ ok: true });
  });
  a.get('/stats', async (_q, r) => { r.json({ ...(await stats(db)), rooms: rooms.map.size, online: [...rooms.map.values()].reduce((s, x) => s + x.players.filter((p) => p.connected).length, 0) }); });
  api.use('/admin', a);
  api.use((_q, r) => { r.status(404).json({ error: 'not_found' }); });
  app.use('/api', api);

  const web = resolve(opt.webDir ?? process.env.WEB_DIR ?? 'dist/web');
  if (existsSync(web)) {
    app.use('/assets', express.static(`${web}/assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(web, { maxAge: '1h', index: false }));
    app.get('/{*path}', (_q, r) => { r.setHeader('Cache-Control', 'no-cache'); r.sendFile('index.html', { root: web }); });
  }
  app.use((e: any, q: Request, r: Response, _n: NextFunction) => {
    if (e instanceof Invalid) return void r.status(e.code === 'not_found' ? 404 : 400).json({ error: e.code, where: e.where });
    const status = e?.status ?? e?.statusCode;
    if (status >= 400 && status < 500) return void r.status(status).json({ error: status === 404 ? 'not_found' : 'bad_request' });
    log('error', 'request failed', { method: q.method, path: q.path, error: String(e?.stack ?? e) });
    r.status(500).json({ error: 'server' });
  });

  const ipOf = (s: Socket) => {
    const f = s.handshake.headers['x-forwarded-for'];
    return hops && typeof f === 'string' ? ((l) => l[Math.max(0, l.length - hops)])(f.split(',').map((x) => x.trim())) || s.handshake.address : s.handshake.address;
  };
  const io = new Server(http, {
    maxHttpBufferSize: 20_000, pingInterval: 10_000, pingTimeout: 12_000, serveClient: false,
    allowRequest: (q, cb) => { const o = q.headers.origin; cb(null, !o || process.env.NODE_ENV !== 'production' || sameHost(o, q.headers.host)); },
  });
  const rooms = new Rooms(io, db, opt.timeScale ?? 1, ipOf);
  return { http, io, rooms, firstCode, close: async () => { for (const r of [...rooms.map.values()]) rooms.close(r, 'restart'); await io.close(); await db.close(); } };
}
function sameHost(origin: string, host?: string) { try { return new URL(origin).host === host; } catch { return false; } }
