import type { ModeId, RoomSettings } from './types.ts';

export const MODES: { id: ModeId; team: boolean }[] = [
  { id: 'starforge', team: true },
  { id: 'dino', team: true },
  { id: 'cyber', team: false },
  { id: 'treasure', team: false },
  { id: 'wild', team: false },
];
export const isTeamMode = (m: ModeId) => MODES.find((x) => x.id === m)!.team;
export const DEFAULT_SETTINGS: RoomSettings = {
  rounds: 12, shuffle: true, speedBonus: true, timeFactor: 1, actionSeconds: 20, autoAdvance: true, chat: true, lateJoin: true, locked: false,
};
export const MAX_PLAYERS = 60;
/**
 * How long one phone shows its own result. A right answer needs a moment; a wrong one needs
 * time to read the correct answer. The room itself waits REVEAL_WRONG_MS, so nobody is held up.
 */
export const REVEAL_OK_MS = 1000, REVEAL_WRONG_MS = 3000;
export const CHAT_COUNT = 8;
/** Every 4th question is special, every 3rd is a storm in the battle-royale modes. */
export const isSpecial = (round: number) => round % 4 === 0;
export const isStorm = (mode: ModeId, round: number) => !isTeamMode(mode) && round % 3 === 0;
export const MAX_HEARTS = 3;

export const STATION = [
  { id: 'core', share: 0.12 }, { id: 'solar', share: 0.15 }, { id: 'habitat', share: 0.18 },
  { id: 'lab', share: 0.18 }, { id: 'dock', share: 0.17 }, { id: 'beacon', share: 0.2 },
] as const;

export const DINO_AREAS = ['flora', 'water', 'nest'] as const;
/** Dinosaurs move in once the habitat reaches these levels. */
export const DINOS = [
  { id: 'leafling', need: { flora: 1, water: 0, nest: 0 }, value: 100 },
  { id: 'puddlefoot', need: { flora: 0, water: 2, nest: 1 }, value: 150 },
  { id: 'hornback', need: { flora: 2, water: 1, nest: 1 }, value: 200 },
  { id: 'longneck', need: { flora: 3, water: 2, nest: 2 }, value: 300 },
  { id: 'skysail', need: { flora: 3, water: 3, nest: 4 }, value: 400 },
  { id: 'thunderking', need: { flora: 5, water: 4, nest: 4 }, value: 600 },
] as const;
export const DINO_MAX_LEVEL = 6;
export const RELICS = ['amber', 'goldenegg', 'starfossil', 'crystaltooth', 'ancientfern'] as const;

export const ISLAND_TILES = 12;
export const TREASURES = {
  shells: 60, map: 80, pearls: 110, idol: 150, crown: 220,
} as const;
export const LEGENDS = ['sunstone', 'moonharp', 'krakencoin', 'stormglass', 'phoenixfeather'] as const;
export const LEGEND_VALUE = 250;
export const BUILDINGS = { market: 4, harbor: 4, lighthouse: 3, museum: 6 } as const;

export const BIOMES = ['meadow', 'wetland', 'forest', 'polar'] as const;
export const SPECIES: Record<string, { common: string[]; rare: string }> = {
  meadow: { common: ['hare', 'ladybird', 'deer'], rare: 'goldeneagle' },
  wetland: { common: ['frog', 'duck', 'otter'], rare: 'kingfisher' },
  forest: { common: ['squirrel', 'badger', 'woodpecker'], rare: 'lynx' },
  polar: { common: ['seal', 'arcticfox', 'puffin'], rare: 'narwhal' },
};
