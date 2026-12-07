import type { Avatar } from './types.ts';

export const CHARS = {
  animals: ['polarbear', 'cat', 'dog', 'fox', 'hedgehog', 'penguin', 'rabbit', 'dinosaur', 'owl'],
  people: ['kid', 'teen'],
  fantasy: ['robot', 'alien', 'astronaut', 'dragon', 'yeti', 'unicorn'],
} as const;
export const ALL_CHARS: string[] = [...CHARS.animals, ...CHARS.people, ...CHARS.fantasy];
export const PARTS = {
  hair: ['none', 'short', 'curly', 'long', 'bun', 'mohawk', 'braids', 'afro'],
  hat: ['none', 'cap', 'beanie', 'crown', 'wizard', 'party', 'explorer', 'viking', 'flower', 'headphones'],
  glasses: ['none', 'round', 'square', 'star', 'shades', 'goggles', 'monocle'],
  outfit: ['none', 'tee', 'hoodie', 'stripes', 'cape', 'spacesuit', 'knight', 'overalls', 'scarf'],
  item: ['none', 'balloon', 'book', 'wand', 'pencil', 'flag', 'icecream', 'star', 'compass'],
  scene: ['antarctica', 'forest', 'space', 'prehistoric', 'city', 'fantasy'],
} as const;
export const COLOR_COUNT = 6;
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export function randomAvatar(): Avatar {
  const char = pick(ALL_CHARS);
  const human = char === 'kid' || char === 'teen';
  return {
    char, color: Math.floor(Math.random() * COLOR_COUNT), hair: human ? pick(PARTS.hair.slice(1)) : 'none',
    hat: Math.random() < 0.55 ? pick(PARTS.hat) : 'none', glasses: Math.random() < 0.4 ? pick(PARTS.glasses) : 'none',
    outfit: pick(PARTS.outfit), item: Math.random() < 0.5 ? pick(PARTS.item) : 'none', scene: pick(PARTS.scene),
  };
}

/** Never trust an avatar that came over the network: unknown parts fall back to safe defaults. */
export function cleanAvatar(x: any): Avatar {
  const part = (k: keyof typeof PARTS) =>
    (PARTS[k] as readonly string[]).includes(x?.[k]) ? (x[k] as string) : PARTS[k][0];
  return {
    char: ALL_CHARS.includes(x?.char) ? x.char : 'fox',
    color: Number.isInteger(x?.color) && x.color >= 0 && x.color < COLOR_COUNT ? x.color : 0,
    hair: part('hair'), hat: part('hat'), glasses: part('glasses'), outfit: part('outfit'), item: part('item'), scene: part('scene'),
  };
}
