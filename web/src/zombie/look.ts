/** The colours of an avatar, the same as in the drawings, for the 3D figures. */
import type { Avatar } from '../../../shared/types.ts';
import { palette } from '../components/Avatar.tsx';

export const palette3d = (a: Avatar): [string, string, string] => palette(a) as [string, string, string];
