import type { ModeId } from '../../../shared/types.ts';
import type { Mode } from '../types.ts';
import { cyber } from './cyber.ts';
import { dino } from './dino.ts';
import { fight } from './fight.ts';
import { homiquiz } from './homiquiz.ts';
import { lava } from './lava.ts';
import { zombie } from './zombie.ts';
import { starforge } from './starforge.ts';
import { sums } from './sums.ts';
import { treasure } from './treasure.ts';
import { wild } from './wild.ts';

export const MODE_IMPL: Record<ModeId, Mode> = { sums, fight, homiquiz, starforge, dino, cyber, treasure, wild, lava, zombie };
