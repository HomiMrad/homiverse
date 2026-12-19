/** The end of Zombie Outbreak on the big screen and on phones: the result as the server tells it once more. */
import { useZombieFeed } from './feed.ts';
import { ZombieResults } from './ZombieHost.tsx';

export function ZombieEnd() {
  const { feed } = useZombieFeed(), w = feed.current.world;
  return w?.final ? <ZombieResults final={w.final} winner={w.winner} /> : null;
}
