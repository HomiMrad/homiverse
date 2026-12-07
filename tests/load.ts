/** Load test against a separately started server: tsx tests/load.ts http://localhost:3000 5 30 */
import { io } from 'socket.io-client';
import { randomAvatar } from '../shared/avatar.ts';
const [base = 'http://localhost:3000', R = '5', P = '30'] = process.argv.slice(2), ms: number[] = [], modes = ['starforge', 'dino', 'cyber', 'treasure', 'wild']; let errors = 0, finished = 0;
const open = () => io(base, { transports: ['websocket'], forceNew: true }), call = (s: any, e: string, d: any = {}) => s.timeout(8000).emitWithAck(e, d).catch(() => ({ ok: false, error: 'timeout' }));
const t0 = Date.now();
await Promise.all(Array.from({ length: +R }, async (_, r) => {
  const h = open(); let hs: any; h.on('state', (x) => (hs = x)); const c = await call(h, 'host:create', { mode: modes[r % 5], quizId: 30, settings: { rounds: 4 } }); if (!c.ok) throw new Error(c.error);
  const done = Array.from({ length: +P }, (_, i) => new Promise<void>(async (end) => {
    const s = open(); let q = 0, a = 0;
    s.on('state', async (x: any) => {
      if (x.phase === 'results') { setTimeout(() => { s.disconnect(); end(); }, 300); return; }
      if (x.phase === 'question' && x.round > q) { q = x.round; const t = Date.now(), y = x.question.type; const k = await call(s, 'player:answer', { round: q, answer: y === 'choice' ? i % 4 : y === 'truefalse' ? i % 2 === 0 : i }); ms.push(Date.now() - t); if (!k.ok) errors++; }
      if (x.phase === 'action' && x.round > a) { a = x.round; const k = await call(s, 'player:act', { round: a, option: 'save' }); if (!k.ok) errors++; }
    });
    const j = await call(s, 'player:join', { pin: c.pin, nick: `Hráč ${i + 1}`, avatar: randomAvatar() }); if (!j.ok) { console.error(j.error); process.exit(1); }
  }));
  while ((hs?.players.length ?? 0) < +P) await new Promise((z) => setTimeout(z, 50));
  await call(h, 'host:next'); await call(h, 'host:next'); await Promise.all(done); finished++; await call(h, 'host:close'); h.disconnect();
}));
ms.sort((a, b) => a - b); console.log(JSON.stringify({ rooms: +R, players: +R * +P, finished, answers: ms.length, errors, medianMs: ms[ms.length >> 1], p95Ms: ms[Math.floor(ms.length * 0.95)], maxMs: ms.at(-1), seconds: Math.round((Date.now() - t0) / 1000) })); process.exit(errors ? 1 : 0);
