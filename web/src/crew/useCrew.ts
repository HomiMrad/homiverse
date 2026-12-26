import { useEffect, useRef, useState } from 'react';
import type { CrewState } from '../../../shared/crew.ts';
import { live } from '../lib.ts';

/**
 * The shared state of a crew game: from the snapshot when it comes, from the live event in between.
 * `ms` is how long ago it arrived (0 during a pause), so every countdown runs smoothly between two messages.
 */
export function useCrew<D>(first: CrewState<D> | null, paused: boolean) {
  const [state, set] = useState(first), at = useRef(performance.now()), [, tick] = useState(0);
  const take = (x: CrewState<D>) => { at.current = performance.now(); set(x); };
  useEffect(() => { if (first) take(first); }, [first]);
  useEffect(() => { const s = live(); s.on('crew', take); return () => { s.off('crew', take); }; }, []);
  useEffect(() => { if (paused) return; const i = setInterval(() => tick((n) => n + 1), 100); return () => clearInterval(i); }, [paused]);
  const ms = paused ? 0 : Math.min(1500, performance.now() - at.current);
  return { state, ms, left: state ? Math.max(0, (state.left ?? 0) - ms) : 0 };
}
export const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
