import { useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import {
  VANISH_MS,
  removalPhase,
  removedResourcesAtom,
  type RemovalPhase,
} from '../state/global/removedContent';

/** Re-render once a removed row has finished fading. */
export function useRemovedSnapshot() {
  const removed = useAtomValue(removedResourcesAtom);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const current = Date.now();
    const waits = removed
      .map((item) => (item.removedAt ? item.removedAt + VANISH_MS - current : 0))
      .filter((wait) => wait > 0);
    if (waits.length === 0) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(...waits) + 32
    );
    return () => window.clearTimeout(timer);
  }, [removed]);

  return { removed, now };
}

export function useRemovalPhase(
  name?: string | null,
  identifier?: string | null
): RemovalPhase {
  const { removed, now } = useRemovedSnapshot();
  return removalPhase(removed, name, identifier, now);
}
