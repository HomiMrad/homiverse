import type { ModeId, RoomSettings } from './types.ts';

/** `team` is only how a mode starts; the host can switch every mode between solo and two teams. */
export const MODES: { id: ModeId; team: boolean }[] = [
  { id: 'sums', team: false },
  { id: 'fight', team: false },
  { id: 'robot', team: false },
  { id: 'loop', team: false },
  { id: 'blackout', team: false },
  { id: 'teacher', team: false },
  { id: 'homiquiz', team: false },
  { id: 'starforge', team: true },
  { id: 'dino', team: true },
  { id: 'cyber', team: false },
  { id: 'treasure', team: false },
  { id: 'wild', team: false },
  { id: 'lava', team: false },
];
export const defaultTeams = (m: ModeId) => MODES.find((x) => x.id === m)?.team ?? false;
export const DEFAULT_SETTINGS: RoomSettings = {
  rounds: 12, shuffle: true, speedBonus: true, timeFactor: 1, autoAdvance: true, chat: true, lateJoin: true, locked: false, teams: false,
};
export const MAX_PLAYERS = 65;
/** modes that run on their own engine and need a few people to be fun */
export const ENGINE_MODES: ModeId[] = ['sums', 'fight', 'robot', 'loop', 'blackout', 'teacher'];
/** Homi Fight, also when the teacher plays the Admin */
export const isFight = (m: ModeId): m is 'fight' | 'teacher' => m === 'fight' || m === 'teacher';
/** the games of ./crew.ts */
export const isCrew = (m: ModeId): m is 'robot' | 'loop' | 'blackout' => m === 'robot' || m === 'loop' || m === 'blackout';
/**
 * How long one phone shows its own result. A right answer needs a moment; a wrong one needs
 * time to read the correct answer. The room itself waits REVEAL_WRONG_MS, so nobody is held up.
 */
export const REVEAL_OK_MS = 1000, REVEAL_WRONG_MS = 3000;
export const CHAT_COUNT = 8;
/** Every 4th question is special: double points, a warp, the T-rex, a master key, a treasure map, a full moon. */
export const isSpecial = (round: number) => round % 4 === 0;
/** Rounds left until the next special question, or null when there is none before the end. */
export const nextSpecial = (round: number, rounds: number) => { for (let r = round + 1; r <= rounds; r++) if (isSpecial(r)) return r - round; return null; };

/** Rocket Race: the track grows with the number of questions, so the best rocket lands at the very end. */
export const TRACK_PER_ROUND = 12;
export const PLANETS = ['moon', 'mars', 'jupiter', 'saturn', 'neptune', 'homistar'] as const;
export const planetAt = (dist: number, track: number) => Math.min(PLANETS.length, Math.floor((dist / track) * PLANETS.length + 1e-9));
/** Heist: locks on a vault, and what opening one is worth. */
export const LOCKS = 5;
export const jackpot = (vault: number) => 300 + 100 * vault;
/** Island Grab: two tiles per player, at least 12 and at most 96. */
export const islandSize = (players: number) => Math.max(12, Math.min(96, players * 2));
