import type { Avatar } from './types.ts';

export const CHARS = {
  animals: ['polarbear', 'cat', 'dog', 'fox', 'hedgehog', 'penguin', 'rabbit', 'dinosaur', 'owl'],
  people: ['kid', 'teen'],
  fantasy: ['robot', 'alien', 'astronaut', 'dragon', 'yeti', 'unicorn'],
} as const;
export const ALL_CHARS: string[] = [...CHARS.animals, ...CHARS.people, ...CHARS.fantasy];
export const PARTS = {
  hair: ['none', 'short', 'curly', 'long', 'bun', 'mohawk', 'braids', 'afro'],
  hat: ['none', 'cap', 'beanie', 'crown', 'wizard', 'party', 'explorer', 'viking', 'flower', 'headphones', 'grad', 'pirate', 'chef', 'halo', 'tophat', 'antenna'],
  glasses: ['none', 'round', 'square', 'star', 'shades', 'goggles', 'monocle', 'heart', 'visor'],
  outfit: ['none', 'tee', 'hoodie', 'stripes', 'cape', 'spacesuit', 'knight', 'overalls', 'scarf', 'labcoat', 'tux', 'jersey'],
  item: ['none', 'balloon', 'book', 'wand', 'pencil', 'flag', 'icecream', 'star', 'compass', 'ruler', 'calculator', 'protractor', 'telescope'],
  scene: ['antarctica', 'forest', 'space', 'prehistoric', 'city', 'fantasy', 'nebula', 'ocean', 'volcano'],
  /** what carries you around the Secret Physicist ship */
  ride: ['hoverboard', 'skateboard', 'saucer', 'cloud', 'rocket', 'scooter', 'carpet', 'bubble'],
  pet: ['none', 'robot', 'kitten', 'owlet', 'slime', 'comet', 'duck', 'dragonling'],
  trail: ['none', 'sparkles', 'stars', 'bubbles', 'flames', 'hearts', 'numbers', 'rainbow'],
} as const;
export const COLOR_COUNT = 10;
/**
 * Items that cost coins. Coins come from playing (saved in this browser only), so this is a reward, never a paywall.
 * Everything else is free from the start.
 */
export const PRICES: Partial<Record<string, number>> = {
  'hat.halo': 80, 'hat.tophat': 50, 'hat.grad': 40, 'hat.pirate': 40, 'hat.antenna': 30,
  'glasses.heart': 30, 'glasses.visor': 50, 'outfit.labcoat': 40, 'outfit.tux': 60, 
  'item.telescope': 50, 'item.calculator': 30, 'item.protractor': 30,
  'scene.nebula': 60, 'scene.ocean': 40, 'scene.volcano': 60,
  'ride.saucer': 80, 'ride.rocket': 100, 'ride.carpet': 70, 'ride.bubble': 60, 'ride.cloud': 40, 'ride.scooter': 30,
  'pet.robot': 60, 'pet.kitten': 50, 'pet.owlet': 50, 'pet.slime': 40, 'pet.comet': 80, 'pet.duck': 40, 'pet.dragonling': 120,
  'trail.sparkles': 30, 'trail.stars': 40, 'trail.bubbles': 40, 'trail.flames': 70, 'trail.hearts': 50, 'trail.numbers': 60, 'trail.rainbow': 100,
  'color.6': 20, 'color.7': 20, 'color.8': 30, 'color.9': 30,
};
export type Part = keyof typeof PARTS;
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export const isFree = (part: string, v: string | number) => !PRICES[`${part}.${v}`];
/** A random look from the free items, so nobody starts with something they could not pick themselves. */
export function randomAvatar(owned: (key: string) => boolean = () => false): Avatar {
  const ok = (k: Part) => (PARTS[k] as readonly string[]).filter((v) => isFree(k, v) || owned(`${k}.${v}`));
  const char = pick(ALL_CHARS);
  const human = char === 'kid' || char === 'teen';
  const maybe = (k: Part, chance: number) => (Math.random() < chance ? pick(ok(k)) : 'none');
  return {
    char, color: pick(Array.from({ length: COLOR_COUNT }, (_, i) => i).filter((i) => isFree('color', i) || owned(`color.${i}`))),
    hair: human ? pick(PARTS.hair.slice(1)) : 'none', hat: maybe('hat', 0.55), glasses: maybe('glasses', 0.4),
    outfit: pick(ok('outfit')), item: maybe('item', 0.5), scene: pick(ok('scene')),
    ride: pick(ok('ride')), pet: maybe('pet', 0.3), trail: maybe('trail', 0.3),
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
    ride: part('ride'), pet: part('pet'), trail: part('trail'),
  };
}
