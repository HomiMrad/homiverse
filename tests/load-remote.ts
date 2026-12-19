/**
 * Load test against a running site, one room, many phones, with optional network trouble.
 *   host and play:   tsx tests/load-remote.ts --url https://homiverse.onrender.com --players 65
 *   join a room:     tsx tests/load-remote.ts --url … --pin 123456 --players 32
 * --delay ms adds that much each way, --jitter ms varies it, --loss % holds back that share of messages for
 * 0.3–1.5 s (what a lost and re-sent packet looks like over TCP). --far N gives only the first N phones the trouble.
 */
import { writeFileSync } from 'node:fs';
import { io, type Socket } from 'socket.io-client';
import { randomAvatar } from '../shared/avatar.ts';

const arg = (k: string, d = '') => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://localhost:3000'), P = +arg('players', '65'), pin0 = arg('pin'), expect = +arg('expect', String(P)), label = arg('label', 'run');
const delay = +arg('delay', '0'), jitter = +arg('jitter', '0'), loss = +arg('loss', '0'), far = +arg('far', String(P)), mode = arg('mode', 'homiquiz'), rounds = +arg('rounds', '6'), quiz = +arg('quiz', '30'), out = arg('out'), tag = arg('tag', 'Bot');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lag = (bad: boolean) => !bad ? 0 : Math.max(0, delay + (Math.random() * 2 - 1) * jitter) + (Math.random() * 100 < loss ? 300 + Math.random() * 1200 : 0);
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : null; };

const t0 = Date.now(), r = { joined: 0, joinErrors: [] as string[], answers: 0, answerErrors: 0, ackMs: [] as number[], spreadMs: [] as number[], disconnects: 0, reachedResults: 0 };
const seen = new Map<number, number[]>(); // round → when each phone saw the question
function open(bad: boolean) {
  const s: Socket = io(url, { transports: ['websocket'], forceNew: true, reconnection: true });
  const call = async (e: string, d: any = {}) => { const t = Date.now(); await wait(lag(bad)); const k = await s.timeout(15000).emitWithAck(e, d).catch(() => ({ ok: false, error: 'timeout' })); await wait(lag(bad)); return { k, ms: Date.now() - t }; };
  const on = (e: string, f: (x: any) => void) => s.on(e, (x: any) => { const l = lag(bad); l ? setTimeout(() => f(x), l) : f(x); });
  return { s, call, on };
}

let pin = pin0, host: ReturnType<typeof open> | undefined, hs: any;
if (!pin) {
  host = open(false); host.on('state', (x) => (hs = x));
  const { k } = await host.call('host:create', { mode, quizId: quiz, settings: { rounds, autoAdvance: true } });
  if (!k.ok) { console.error('host:create', k.error); process.exit(1); }
  pin = k.pin; console.log(`PIN ${pin}`);
}
const phones = Array.from({ length: P }, (_, i) => new Promise<void>((done) => {
  const bad = i < far, c = open(bad); let q = 0, joined = false, ended = false; const nick = `${tag} ${i + 1}`;
  c.s.on('disconnect', (why) => { if (why !== 'io client disconnect') r.disconnects++; });
  c.on('state', async (x: any) => {
    if (x.phase === 'results') { if (ended) return; ended = true; r.reachedResults++; setTimeout(() => { c.s.disconnect(); done(); }, 500); return; }
    if (x.phase === 'question' && x.round > q) {
      q = x.round; (seen.get(q) ?? seen.set(q, []).get(q)!).push(Date.now());
      await wait(800 + Math.random() * 5000); // a person reads and taps
      const y = x.question?.type, { k, ms } = await c.call('player:answer', { round: q, answer: y === 'choice' ? Math.floor(Math.random() * 4) : y === 'truefalse' ? Math.random() < 0.5 : Math.floor(Math.random() * 20) - 10 });
      r.answers++; r.ackMs.push(ms); if (!k.ok && k.error !== 'late') r.answerErrors++;
    }
  });
  (async () => {
    await wait(i * 40); // phones arrive over a few seconds, not all in one millisecond
    const { k } = await c.call('player:join', { pin, nick, avatar: randomAvatar() });
    if (k.ok) { r.joined++; joined = true; } else { r.joinErrors.push(k.error); c.s.disconnect(); done(); }
  })();
  setTimeout(() => { if (joined) { c.s.disconnect(); } done(); }, 12 * 60_000);
}));
if (host) {
  const until = Date.now() + 5 * 60_000;
  while ((hs?.players?.length ?? 0) < expect && Date.now() < until) await wait(200);
  console.log(`players in room: ${hs?.players?.length}`);
  await host.call('host:next'); await host.call('host:next');
}
await Promise.all(phones);
for (const [, ts] of seen) { const a = Math.min(...ts); r.spreadMs.push(...ts.map((t) => t - a)); }
const res = { label, url, mode, players: P, far, delay, jitter, loss, joined: r.joined, joinErrors: r.joinErrors, reachedResults: r.reachedResults, answers: r.answers, answerErrors: r.answerErrors, disconnects: r.disconnects,
  answerAck: { median: pct(r.ackMs, 0.5), p95: pct(r.ackMs, 0.95), max: pct(r.ackMs, 1) }, questionArrivalSpread: { median: pct(r.spreadMs, 0.5), p95: pct(r.spreadMs, 0.95), max: pct(r.spreadMs, 1) }, seconds: Math.round((Date.now() - t0) / 1000) };
console.log(JSON.stringify(res, null, 1)); if (out) writeFileSync(out, JSON.stringify(res, null, 1));
host?.s.disconnect(); process.exit(0);
