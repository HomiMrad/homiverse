/**
 * Zombie Outbreak simulator: plays whole games against the real engine, much faster than real time.
 * "People" here are simple robots that behave like a class: they walk to their station, answer at a given
 * accuracy every few seconds, shoot zombies they have seen, vote, and bite when they are the zombie.
 */
import { randomAvatar } from '../shared/avatar.ts';
import type { Question } from '../shared/types.ts';
import { Z_TIMES } from '../shared/zombie.ts';
import { Zombie } from '../server/game/zombie.ts';
import type { GP } from '../server/game/types.ts';

export function mulberry(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const Q = (): Question => ({ id: 0, quizId: 0, position: 0, type: 'choice', text: { cs: '1+1', en: '1+1' }, data: { options: ['2', '3', '4', '5'].map((x) => ({ cs: x, en: x })), correct: 0 }, explanation: { cs: '', en: '' }, difficulty: 'medium', grade: 6, topicId: 0, timeLimit: 20 } as Question);
const gp = (i: number): GP => ({ id: `p${i}`, token: '', ip: '', nick: `Hráč ${i + 1}`, avatar: randomAvatar(), team: null, socketId: null, connected: true, ready: true, correct: 0, wrong: 0, streak: 0, fastMs: 0, answer: null, answered: false, answerMs: 0, last: null, outcome: null, moved: 0, data: null, flags: new Map(), nickLocked: false, chatAt: [] });

export interface SimResult { infectedReal: number; winner: string; seconds: number; stagesSeen: string[]; zombiesStart: number; infected: number; killedZ: number; friendly: number; barrierMin: number; crates: number; clues: number; coreLeft: number | null; logs: string[] }
export function simulate(people: number, acc: number, seed: number, opts: { idleShare?: number } = {}): SimResult {
  const rand = mulberry(seed), players = Array.from({ length: people }, (_, i) => gp(i)), logs: string[] = [];
  let over = false;
  const g = new Zombie(players, {
    seed, difficulty: () => 'medium', next: () => Q(), rand, toPlayer() {}, broadcast() {}, refresh() {}, over: () => { over = true; }, paused: () => false,
    log: (k, x) => logs.push(x ? `${k} ${JSON.stringify(x)}` : k),
  });
  g.start(); g.stop();
  const zStart = [...g.zs.values()].filter((z) => z.side === 'zombie').length;
  const next = new Map<string, number>(), stages = new Set<string>(); let t = 0, barrierMin = 100, friendly = 0;
  // some of a class always drifts off: they answer much less
  const idle = new Set(players.filter(() => rand() < (opts.idleShare ?? 0.15)).map((p) => p.id));
  const fits = (id: string) => {
    const z = g.zs.get(id)!, type = ['kid', 'teen'].includes(z.avatar.char) ? 'person' : ['robot', 'alien', 'astronaut', 'dragon', 'yeti', 'unicorn'].includes(z.avatar.char) ? 'fantasy' : 'animal';
    return g.clues.every((c) => c.key === 'letter' ? z.nick.trim()[0]?.toUpperCase() === c.params.x : c.key === 'char' ? type === c.params.x : c.key === 'hat' ? z.avatar.hat !== 'none' : c.key === 'nohat' ? z.avatar.hat === 'none' : c.key === 'glasses' ? z.avatar.glasses !== 'none' : c.key === 'noglasses' ? z.avatar.glasses === 'none' : true);
  };
  const suspects = () => g.clues.length < 2 ? [] : g.players().filter((x) => !x.bot && x.shown === 'human' && fits(x.id));
  while (!over && t < 20 * 60_000) {
    g.step(250); t += 250; stages.add(g.stage); barrierMin = Math.min(barrierMin, g.barrier);
    for (const p of players) {
      const z = g.zs.get(p.id)!;
      if (z.shown === 'dead' || g.clock < (next.get(p.id) ?? 0)) continue;
      next.set(p.id, g.clock + (idle.has(p.id) ? 9000 : 3200) + rand() * 3000);
      const v = g.view(p)!;
      if (g.stage === 'traitor') {
        if (!v.voted) { const shown = g.players().find((x) => x.shown === 'zombie'), sus = suspects().filter((x) => x.id !== p.id), others = g.players().filter((x) => x.id !== p.id && x.shown !== 'dead' && !x.bot); const pool = sus.length ? sus : others; const pick = shown ?? pool[Math.floor(rand() * pool.length)]; if (pick) g.vote(p, pick.id); }
        continue;
      }
      if (v.to) continue;
      if (!v.q) { const want = g.stage === 'core' ? 'field' : v.actAt[Math.floor(rand() * v.actAt.length)]; if (want && want !== v.at) g.go(p, want); continue; }
      if (v.side === 'zombie' && v.charges >= 1 && v.biteCd === 0) {
        const prey = g.players().filter((x) => x.at === v.at && !x.to && x.id !== p.id && g.zs.get(x.id)!.side === 'human');
        if (prey.length) { g.bite(p, prey[Math.floor(rand() * prey.length)].id); continue; }
      }
      // fighters shoot a zombie they can see; now and then somebody shoots on a hunch and may hit a friend
      if (g.stage === 'wave' && (v.role === 'warrior' || v.role === 'courier') && !v.target && !v.benched) {
        const seen = g.players().find((x) => x.shown === 'zombie' && !x.to && x.at.length && (x.at === v.at || ['barrier', 'guns', 'yard'].includes(x.at) && ['barrier', 'guns', 'yard'].includes(v.at)));
        const sus = suspects().filter((x) => x.id !== p.id && x.at === v.at && !x.to);
        if (seen) g.target(p, seen.id);
        else if (sus.length && sus.length <= 3 && rand() < 0.5) { const s = sus[Math.floor(rand() * sus.length)]; if (g.target(p, s.id).ok && g.zs.get(s.id)!.side === 'human') friendly++; }
        else if (rand() < 0.02) { const any = g.players().filter((x) => x.id !== p.id && x.at === v.at && x.shown === 'human'); const s = any[Math.floor(rand() * any.length)]; if (s && g.target(p, s.id).ok && g.zs.get(s.id)!.side === 'human') friendly++; }
      }
      const v2 = g.view(p)!; if (!v2.q) continue;
      g.answer(p, v2.q.key, rand() < acc ? 0 : 1);
    }
  }
  const all = [...g.zs.values()];
  return {
    winner: g.winner ?? 'none', seconds: Math.round(t / 1000), stagesSeen: [...stages], zombiesStart: zStart,
    infected: all.filter((z) => z.side === 'zombie' && !z.first).length, infectedReal: all.filter((z) => z.side === 'zombie' && !z.first && !z.bot).length, killedZ: all.filter((z) => z.shown === 'dead').length, friendly,
    barrierMin: Math.round(barrierMin), crates: all.reduce((s, z) => s + z.stats.crates, 0), clues: g.clues.length, coreLeft: g.stage === 'over' ? g.core : null, logs,
  };
}
/** the longest a game can run: every stage at full length */
export const MAX_GAME_S = (Z_TIMES.brief + 3 * (Z_TIMES.work + Z_TIMES.wave + Z_TIMES.scene) + 2 * Z_TIMES.scene + Z_TIMES.scene + Z_TIMES.traitor + Z_TIMES.scene + Z_TIMES.core + Z_TIMES.over) / 1000;

if (process.argv[1]?.endsWith('zsim.ts')) {
  const runs = +(process.argv[2] ?? 10);
  console.log(`size  acc   humans-win  avg-min  infected  zombies-killed  min-barrier  crates  clues`);
  for (const acc of [0.55, 0.7, 0.85]) for (let n = 20; n <= 65; n += 5) {
    let hw = 0, sec = 0, inf = 0, kz = 0, bar = 0, cr = 0, cl = 0;
    for (let r = 0; r < runs; r++) { const s = simulate(n, acc, 1000 * n + r * 7 + Math.round(acc * 100)); if (s.winner === 'humans') hw++; sec += s.seconds; inf += s.infected; kz += s.killedZ; bar += s.barrierMin; cr += s.crates; cl += s.clues; }
    console.log(`${String(n).padStart(4)}  ${acc.toFixed(2)}  ${String(Math.round(hw / runs * 100)).padStart(8)} %  ${(sec / runs / 60).toFixed(1).padStart(6)}  ${(inf / runs).toFixed(1).padStart(8)}  ${(kz / runs).toFixed(1).padStart(14)}  ${(bar / runs).toFixed(0).padStart(11)}  ${(cr / runs).toFixed(0).padStart(6)}  ${(cl / runs).toFixed(1).padStart(5)}`);
  }
}
