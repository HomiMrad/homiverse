/**
 * Homi Fight bots that fill a small class: each one runs the real hero physics on the server, as a phone would,
 * jumps over obstacles and at the danger with a human reaction time (sometimes late or not at all)
 * and answers revive and shield problems after a few seconds of thinking, right most of the time.
 */
import { ARENA, body, DIFF_N, MINION_SPEED, RUN, SLAM_SPEED, step, WALL_X, type Body, type FightTick } from '../../shared/fight.ts';
import type { Fight } from './fight.ts';
import type { GP } from './types.ts';

const SKILL = 0.8, ACCURACY = 0.7, FRAME = 33;
interface Bot { p: GP; b: Body | null; plan: number[]; seen: Set<string>; answerAt: number; lastSent: number }

export class FightBots {
  private bots: Bot[]; private timer: NodeJS.Timeout | null = null; private tk: FightTick | null = null;
  constructor(private g: Fight, players: GP[], private rand: () => number, private paused: () => boolean) {
    this.bots = players.filter((p) => p.bot).map((p) => ({ p, b: null, plan: [], seen: new Set(), answerAt: 0, lastSent: 0 }));
  }
  get any() { return this.bots.length > 0; }
  start() { if (this.bots.length) this.timer = setInterval(() => this.frame(), FRAME); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  /** the tick every phone gets: where the lasers, shock waves and small admins are */
  see(tk: FightTick) { this.tk = tk; }
  private gauss() { let u = 0, v = 0; while (!u) u = this.rand(); while (!v) v = this.rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  private frame() {
    const g = this.g, now = Date.now();
    if (this.paused() || g.stage === 'over') return;
    const boss = g.diff, warn = [1400, 1200, 1050][DIFF_N[boss]];
    for (const bot of this.bots) {
      const s = g.fp.get(bot.p.id);
      if (!s) continue;
      if (s.problem) { this.think(bot, s.problem, now); }
      else bot.answerAt = 0;
      if (s.down || !['run', 'rest', 'fight'].includes(g.stage)) { bot.b = null; continue; }
      if (!bot.b || s.fix) { bot.b = body(s.x, s.y); s.fix = false; }
      const arena = g.inArena(), lv = arena ? ARENA : g.course, b = bot.b;
      // obstacles: a jump about a tile before most of them
      if (!arena) for (const [ox] of g.course.obstacles) { const d = ox - b.x, key = `o${ox}`; if (d > 0 && d < 1.6 && !bot.seen.has(key)) { bot.seen.add(key); if (this.rand() < SKILL + 0.07) bot.plan.push(now + Math.max(0, ((d - 1.1) / RUN) * 1000 + this.gauss() * 60)); } }
      // the danger: a jump around the moment it arrives, a reaction time late or a little early
      const tk = this.tk;
      if (tk) {
        for (const [id, x0, x1, , , on, part] of tk.lz) { const key = `l${id}`; if (bot.seen.has(key)) continue; const until = on ? 0 : (1 - part) * warn, at = b.x + (arena ? 0 : (RUN * until) / 1000); if (until < 900 && at + 0.35 > x0 && at - 0.35 < x1) { bot.seen.add(key); if (this.rand() < SKILL) bot.plan.push(now + until + 120 + this.gauss() * 150); } }
        tk.wv.forEach((wx, i) => { const d = wx - b.x, key = `wave${i}:${Math.floor(now / 4000)}`; if (d > 0 && d < SLAM_SPEED * 0.9 && !bot.seen.has(key)) { bot.seen.add(key); if (this.rand() < SKILL) bot.plan.push(now + (d / SLAM_SPEED) * 1000 + 150 + this.gauss() * 150); } });
        for (const [id, mx] of tk.mn) { const key = `m${id}`, d = mx - b.x; if (mx < WALL_X - 0.6 && d > 0 && d < 3 && !bot.seen.has(key)) { bot.seen.add(key); if (this.rand() < SKILL) bot.plan.push(now + (d / MINION_SPEED[DIFF_N[boss]]) * 1000 + 150 + this.gauss() * 150); } }
      }
      bot.plan.sort((a, z) => a - z);
      let jump = false; if (bot.plan.length && bot.plan[0] <= now) { bot.plan.shift(); jump = true; }
      step(lv, b, g.stage === 'run' ? 1 : 0, jump, FRAME / 1000, g.gates);
      if (now - bot.lastSent >= 90) { s.moveAt = now - 100; g.move(bot.p, b.x, b.y, b.vx, b.vy); bot.lastSent = now; }
    }
  }
  private think(bot: Bot, pr: NonNullable<ReturnType<Fight['fp']['get']>>['problem'], now: number) {
    if (!pr) return;
    if (!bot.answerAt) bot.answerAt = now + 3500 + this.rand() * 5000;
    if (now < bot.answerAt || pr.lock > 0) return;
    const q = pr.q, ok = this.rand() < ACCURACY;
    const a = q.type === 'choice' ? (ok ? q.data.correct : (q.data.correct! + 1) % (q.data.options?.length ?? 4)) : q.type === 'truefalse' ? (ok ? q.data.truth : !q.data.truth) : ok ? q.data.answer : q.data.answer! + 1;
    this.g.answer(bot.p, pr.key, a); bot.answerAt = 0;
  }
}
