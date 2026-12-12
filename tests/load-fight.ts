/**
 * Homi Fight under load: tsx tests/load-fight.ts [rooms] [players] [seconds]
 * Every phone runs and jumps with the real physics and reports its position 11 times a second, like a real phone.
 * Half of the time is measured on the run, half in the arena with minions, lasers and shooting.
 * The clients live in this process too, so the total CPU is an upper bound; the game loop of the server is measured on its own.
 */
import { performance } from 'node:perf_hooks';
import { io, type Socket } from 'socket.io-client';
import { randomAvatar } from '../shared/avatar.ts';
import { ARENA, body, course, step, type Body, type FightTick, type FightView } from '../shared/fight.ts';
import { Fight } from '../server/game/fight.ts';
import { startServer } from './helpers.ts';

const [R = '1', P = '30', S = '20'] = process.argv.slice(2);
const srv = await startServer(1);
// time spent in the server's game loop: physics checks, hits, the boss, building and sending every tick
let loopMs = 0;
const tick = (Fight.prototype as any).tick;
(Fight.prototype as any).tick = function (this: Fight) { const t = performance.now(); tick.call(this); loopMs += performance.now() - t; };
const open = () => io(srv.base, { transports: ['websocket'], forceNew: true }), call = (s: Socket, e: string, d: any = {}) => s.timeout(8000).emitWithAck(e, d).catch(() => ({ ok: false, error: 'timeout' }));
let ticks = 0, bytes = 0, fixes = 0, moves = 0;
const socks: Socket[] = [], pins: string[] = [];
for (let r = 0; r < +R; r++) {
  const h = open(); socks.push(h);
  const c = await call(h, 'host:create', { mode: 'fight', practice: { topic: 'negative', difficulty: 'rising' }, settings: { fight: { boss: 'medium' } } }); if (!c.ok) throw new Error(c.error);
  pins.push(c.pin);
  for (let i = 0; i < +P; i++) {
    const s = open(); socks.push(s);
    let me: Body | null = null, seed = 0, st = 'intro', gates = 0, dir = 1, jumpAt = Date.now() + Math.random() * 1500, last = Date.now();
    s.on('state', (x: any) => { const v = x?.me?.data as FightView | null; if (v?.seed) seed = v.seed; });
    s.on('fight', (t: FightTick) => { ticks++; bytes += JSON.stringify(t).length; st = t.st; gates = t.gates; if (!me) { const m = t.ps.find((p) => p[0] === myId); if (m) me = body(m[1], m[2]); } });
    s.on('fme', (x: { fix?: [number, number] }) => { if (x.fix) { fixes++; me = body(x.fix[0], x.fix[1]); } });
    const j = await call(s, 'player:join', { pin: c.pin, nick: `Hráč ${i + 1}`, avatar: randomAvatar() }); if (!j.ok) throw new Error(j.error);
    let myId = '';
    s.once('state', (x: any) => { myId = x.me.id; });
    setInterval(() => {
      const now = Date.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!me || !seed || !['run', 'rest', 'fight'].includes(st)) return;
      const arena = st !== 'run', lv = arena ? ARENA : course(seed, 'medium');
      if (arena && Math.random() < 0.02) dir = -dir;
      const jump = now > jumpAt; if (jump) jumpAt = now + 600 + Math.random() * 1400;
      const x0 = me.x; step(lv, me, arena ? dir : 1, jump || (me.vx === 0 && me.ground), dt, gates);
      if (arena && Math.abs(me.x - x0) < 0.01) dir = -dir;
      if (me.y > 17) return;
      moves++; s.volatile.emit('f:move', { x: me.x, y: me.y, vx: me.vx, vy: me.vy });
    }, 90).unref();
  }
  await call(h, 'host:next'); await call(h, 'host:next');
}
await new Promise((z) => setTimeout(z, 5500));
for (const pin of pins) (srv.rooms.map.get(pin)!.fight as any).stageT = 6000;
await new Promise((z) => setTimeout(z, 1500));
const measure = async (secs: number) => {
  ticks = 0; bytes = 0; fixes = 0; moves = 0; loopMs = 0;
  const cpu0 = process.cpuUsage(), t0 = Date.now(), el0 = performance.eventLoopUtilization();
  await new Promise((z) => setTimeout(z, secs * 1000));
  const cpu = process.cpuUsage(cpu0), s = (Date.now() - t0) / 1000, elu = performance.eventLoopUtilization(el0), n = +R * +P;
  return {
    seconds: Math.round(s), gameLoopPercentOfOneCore: +((loopMs / (s * 1000)) * 100).toFixed(1), totalCpuPercentWithClients: Math.round(((cpu.user + cpu.system) / 1000 / (s * 1000)) * 100),
    eventLoopBusy: Math.round(elu.utilization * 100) + '%', ticksPerPhonePerSecond: +(ticks / n / s).toFixed(1), kbPerPhonePerSecond: +(bytes / 1024 / n / s).toFixed(2),
    movesPerPhonePerSecond: +(moves / n / s).toFixed(1), correctedMoves: fixes,
  };
};
const run = await measure(+S / 2);
// into the arena: everybody shoots, the Admin attacks and sends small admins
for (const pin of pins) { const f = srv.rooms.map.get(pin)!.fight!; for (let i = 0; i < 3; i++) { (f as any).sectionT = 1e9; await new Promise((z) => setTimeout(z, 250)); } (f as any).stageT = 19900; }
await new Promise((z) => setTimeout(z, 3000));
for (const pin of pins) { const f = srv.rooms.map.get(pin)!.fight!; (f as any).summon(); }
const arena = await measure(+S / 2);
const f0 = srv.rooms.map.get(pins[0])!.fight!;
console.log(JSON.stringify({ rooms: +R, players: +R * +P, run, arena, bossHpLeft: `${Math.round((f0.boss.hp / f0.boss.max) * 100)}%`, stage: f0.stage }, null, 1));
for (const s of socks) s.disconnect();
srv.io.close(); await srv.db.close(); process.exit(0);
