/**
 * Secret Physicist under load, in one process so the server's own CPU time can be measured:
 * tsx tests/load-sums.ts [rooms] [players] [seconds]
 * Every phone drives around at walking speed and sends 14 moves a second, like a real phone.
 */
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { io, type Socket } from 'socket.io-client';
import { randomAvatar } from '../shared/avatar.ts';
import { SPEED, step, type SumsTick } from '../shared/sums.ts';
import { startServer } from './helpers.ts';

const [R = '1', P = '30', S = '20', BASE = '', PID = ''] = process.argv.slice(2);
// with a base address the server runs in its own process, so its CPU time is the server's alone
const srv = BASE ? ({ base: BASE, io: { close() {} }, db: { close: async () => {} } } as any) : await startServer(1);
const require = createRequire(import.meta.url);
const procCpu = () => { if (!PID) return 0; const f = require('node:fs').readFileSync(`/proc/${PID}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) * 10; };
const open = () => io(srv.base, { transports: ['websocket'], forceNew: true }), call = (s: Socket, e: string, d: any = {}) => s.timeout(8000).emitWithAck(e, d).catch(() => ({ ok: false, error: 'timeout' }));
let ticks = 0, bytes = 0, fixes = 0, actions = 0, actionMs: number[] = [];
const socks: Socket[] = [];
for (let r = 0; r < +R; r++) {
  const h = open(); socks.push(h);
  const c = await call(h, 'host:create', { mode: 'sums', practice: { topic: 'negative', difficulty: 'rising' } }); if (!c.ok) throw new Error(c.error);
  for (let i = 0; i < +P; i++) {
    const s = open(); socks.push(s);
    let me: { x: number; y: number } | null = null, dir = Math.random() * Math.PI * 2;
    s.on('sums', (t: SumsTick) => { ticks++; bytes += JSON.stringify(t).length; if (t.fix) fixes++; if (!me || t.fix) me = { x: t.fix?.[0] ?? t.me.x, y: t.fix?.[1] ?? t.me.y }; });
    const j = await call(s, 'player:join', { pin: c.pin, nick: `Hráč ${i + 1}`, avatar: randomAvatar() }); if (!j.ok) throw new Error(j.error);
    // walk like a phone: 70 ms steps, turning now and then and at walls
    setInterval(() => {
      if (!me) return;
      if (Math.random() < 0.03) dir = Math.random() * Math.PI * 2;
      const d = SPEED * 0.1, [nx, ny] = step(me.x, me.y, Math.cos(dir) * d, Math.sin(dir) * d);
      if (Math.hypot(nx - me.x, ny - me.y) < d * 0.3) dir = Math.random() * Math.PI * 2;
      me = { x: nx, y: ny }; s.volatile.emit('s:move', { x: nx, y: ny, l: Math.cos(dir) < 0 });
    }, 100).unref();
    // and press a button now and then, like a real class
    setInterval(async () => { const t = Date.now(); await call(s, 's:use', { target: 'scope' }); actionMs.push(Date.now() - t); actions++; }, 3000 + Math.random() * 2000).unref();
  }
  await call(h, 'host:next'); await call(h, 'host:next');
}
await new Promise((z) => setTimeout(z, 7000));
ticks = 0; bytes = 0; fixes = 0; actionMs = [];
const p0 = procCpu(), cpu0 = process.cpuUsage(), t0 = Date.now(), el0 = performance.eventLoopUtilization();
await new Promise((z) => setTimeout(z, +S * 1000));
const pMs = procCpu() - p0, cpu = process.cpuUsage(cpu0), secs = (Date.now() - t0) / 1000, elu = performance.eventLoopUtilization(el0);
actionMs.sort((a, b) => a - b);
console.log(JSON.stringify({
  rooms: +R, players: +R * +P, seconds: Math.round(secs),
  // the clients live in this process too, so this is an upper bound for the server alone
  ...(PID ? { serverCpuPercentOfOneCore: +((pMs / (secs * 1000)) * 100).toFixed(1) } : {}),
  cpuPercentOfOneCore: Math.round(((cpu.user + cpu.system) / 1000 / (secs * 1000)) * 100), eventLoopBusy: Math.round(elu.utilization * 100) + '%',
  ticksPerPhonePerSecond: +(ticks / (+R * +P) / secs).toFixed(1), kbPerPhonePerSecond: +(bytes / 1024 / (+R * +P) / secs).toFixed(2), refusedMoves: fixes,
  actionMedianMs: actionMs[actionMs.length >> 1], actionP95Ms: actionMs[Math.floor(actionMs.length * 0.95)],
}));
for (const s of socks) s.disconnect();
srv.io.close(); await srv.db.close(); process.exit(0);
