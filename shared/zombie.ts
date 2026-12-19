/**
 * Zombie Outbreak: Bastion 9. What the server and the screens both need: roles, stations, timings,
 * the shape of the public world and of each phone's private view.
 *
 * The world is in metres: x to the right of the base's door, y up, z out of the door. The door faces +z,
 * the battlefield lies behind the base (−z), the underground base sits under the building and is seen
 * through an open pit on its right side (+x).
 */
import type { Avatar, PublicQuestion } from './types.ts';

export const Z_MIN_PLAYERS = 20, Z_TOTAL = 100, Z_PER_ZOMBIE = 20;
export const ROLES = ['intel', 'logistics', 'courier', 'warrior', 'civilian'] as const;
export type Role = (typeof ROLES)[number];
/** the share of each role: intel 30 %, logistics 15 %, couriers 5 %, warriors 35 %, civilians 15 % */
export const ROLE_SHARE: Record<Role, number> = { intel: 0.3, logistics: 0.15, courier: 0.05, warrior: 0.35, civilian: 0.15 };

export const STATIONS = ['yard', 'barrier', 'guns', 'drop', 'intel', 'logistics', 'armory', 'cameras', 'lounge', 'archive', 'field'] as const;
export type Station = (typeof STATIONS)[number];
export type Zone = 'surface' | 'under' | 'drop' | 'field';
export const ZONE: Record<Station, Zone> = { yard: 'surface', barrier: 'surface', guns: 'surface', drop: 'drop', intel: 'under', logistics: 'under', armory: 'under', cameras: 'under', lounge: 'under', archive: 'under', field: 'field' };
/** seconds to walk from one zone to another; going under or coming up is through the door, which takes its own moment */
export function travelMs(a: Station, b: Station) {
  if (a === b) return 0;
  const za = ZONE[a], zb = ZONE[b];
  if (za === zb) return 2000;
  const t: Record<string, number> = { 'surface-under': 3500, 'surface-drop': 4000, 'under-drop': 7000, 'surface-field': 4000, 'under-field': 7000, 'drop-field': 6000 };
  return t[`${za}-${zb}`] ?? t[`${zb}-${za}`] ?? 5000;
}
/** where each role works during a shift */
export const WORK_AT: Record<Role, Station> = { intel: 'intel', logistics: 'logistics', courier: 'drop', warrior: 'armory', civilian: 'lounge' };
/** where each role may act during a wave */
export const WAVE_AT: Record<Role, Station[]> = { intel: ['intel'], logistics: ['barrier'], courier: ['drop', 'yard'], warrior: ['barrier', 'guns', 'cameras'], civilian: ['guns', 'barrier', 'lounge'] };
/** civilians may help anywhere but at the shipping desk and the drop zone */
export const CIVILIAN_OK: Station[] = ['intel', 'armory', 'lounge', 'guns', 'barrier', 'yard', 'cameras', 'archive'];

export type Stage = 'brief' | 'scene' | 'work' | 'wave' | 'traitor' | 'core' | 'over';
/** game time of each part, in ms */
export const Z_TIMES = { brief: 30000, scene: 6000, work: 45000, wave: 45000, traitor: 25000, core: 45000, over: 8000 } as const;
export const WAVES = 3, SHIFT_NEED = 2, PUNISH_N = 5, ALERT_MS = 12000, LOCK_MS = 1500, BITE_CD = 8000, STUN_MS = 8000, MAX_ITEMS = 4;
/** two drops per shift, at these moments of the shift */
export const DROPS_AT = [14000, 32000];
export const TWISTS = ['power', 'fog', 'storm', 'breakdown', 'rush', 'night'] as const;
export type Twist = (typeof TWISTS)[number];
export const SUPPLIES = ['ammo', 'barrier', 'cannon', 'tank'] as const;
export type Supply = (typeof SUPPLIES)[number];
/** countries a supply can come from; one is the right one each shift and Intel finds out which */
export const COUNTRIES = ['cz', 'de', 'pl', 'sk', 'at', 'fr', 'it', 'es', 'se', 'no', 'fi', 'uk', 'us', 'ca', 'jp', 'kr', 'br', 'au'] as const;
export const MAX_TANKS = 4, MAX_CANNONS = 6, BARRIER_MAX = 100;

export type ItemKind = 'clue' | 'msg' | 'key' | 'flare' | 'cell';
export interface Item { id: number; kind: ItemKind; key?: string; params?: Record<string, string | number>; from?: string }
/** the messages anybody can send; zombies can send them too, so a message is never proof */
export const MSG = ['suspect', 'safe', 'meet', 'ammo', 'drop', 'help'] as const;
export type MsgKind = (typeof MSG)[number];

/** what the phone is answering right now and what a right answer does */
export type ActKind = 'task' | 'shoot' | 'heavy' | 'repair' | 'power' | 'carry' | 'scan' | 'punish' | 'vote' | 'core' | 'archive' | 'help';

/** the Boss's lines: each has an English recording (if the file exists) and subtitles in every language */
export const BOSS_LINES = ['intro', 'role.intel', 'role.logistics', 'role.courier', 'role.warrior', 'role.civilian', 'role.zombie', 'wave', 'tw.power', 'tw.fog', 'tw.storm', 'tw.breakdown', 'tw.rush', 'tw.night', 'shift', 'traitor', 'core', 'win', 'lose'] as const;
export type BossLine = (typeof BOSS_LINES)[number];

export interface ZPlayerPub {
  id: string; nick: string; avatar: Avatar; bot: boolean; at: Station; to: Station | null;
  /** only what everybody may know: a zombie shows only once it has been hit or bitten in the open */
  shown: 'human' | 'zombie' | 'dead'; role: Role; slot: number; benched: boolean;
}
export interface ZHorde { id: number; d: number; hp: number; kind: 0 | 1 | 2 }
export interface ZEvent { k: 'shot' | 'heavy' | 'hitz' | 'ff' | 'bite' | 'crate' | 'repair' | 'boom' | 'breach' | 'core' | 'clue' | 'reveal'; a?: string; b?: string | number; n?: number }
export interface ZWorld {
  stage: Stage; scene: BossLine | null; left: number; total: number; wave: number; twist: Twist | null; twists: Twist[];
  barrier: number; barrierMax: number; ammo: number; tanks: number; cannons: number; power: boolean; flareMs: number;
  horde: ZHorde[]; hordeLeft: number; core: number; coreMax: number;
  supply: Supply; country: string | null; countries: string[]; intel: number; intelNeed: number; order: number;
  drops: { at: number; crates: number; type: Supply }[]; clues: { key: string; params: Record<string, string | number> }[];
  players: ZPlayerPub[]; humans: number; zombiesShown: number; zombiesLeft: number | null; votes: Record<string, number>;
  events: ZEvent[]; winner: 'humans' | 'zombies' | null; seed: number;
  /** at the end only: who everybody really was, and what they did */
  final?: { id: string; nick: string; side: 'human' | 'zombie'; first: boolean; points: number; stats: ZView['stats'] }[];
}
export interface ZView {
  role: Role; side: 'human' | 'zombie'; lives: number; at: Station; to: Station | null; arriveMs: number; alert: boolean;
  act: ActKind | null; actAt: Station[]; q: (PublicQuestion & { key: number }) | null; lock: number; shift: number; shiftDone: boolean;
  punish: number; benched: boolean; shiftRight: number; items: Item[]; target: string | null; charges: number; biteCd: number; stunned: number;
  voted: string | null; first: boolean; stats: { right: number; wrong: number; shots: number; hits: number; bites: number; crates: number; clues: number };
}
export const zEmptyStats = () => ({ right: 0, wrong: 0, shots: 0, hits: 0, bites: 0, crates: 0, clues: 0 });
