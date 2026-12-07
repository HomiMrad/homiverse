import type { ModeId } from '../../../shared/types.ts';
import type { Mode } from '../types.ts';
import { cyber } from './cyber.ts';
import { dino } from './dino.ts';
import { starforge } from './starforge.ts';
import { treasure } from './treasure.ts';
import { wild } from './wild.ts';
/** Add a new game mode here, in shared/modes.ts and in the translations. */
export const MODE_IMPL: Record<ModeId, Mode> = { starforge, dino, cyber, treasure, wild };
