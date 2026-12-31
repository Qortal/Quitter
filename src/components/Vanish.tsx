import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Box } from '@mui/material';
import { VANISH_MS } from '../state/global/removedContent';

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function Vanishing({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  if (!active) return children;
  return (
    <Box
      data-vanishing=""
      sx={{
        display: 'grid',
        gridTemplateRows: '1fr',
        minHeight: 0,
        pointerEvents: 'none',
        animation: `torqVanish ${VANISH_MS}ms ease forwards`,
        '@keyframes torqVanish': {
          '0%': {
            opacity: 1,
            transform: 'translateY(0) scale(1)',
            gridTemplateRows: '1fr',
          },
          '70%': {
            opacity: 0,
            transform: 'translateY(-4px) scale(0.985)',
          },
          '100%': {
            opacity: 0,
            transform: 'translateY(-6px) scale(0.98)',
            gridTemplateRows: '0fr',
          },
        },
        '& > *': {
          minHeight: 0,
          overflow: 'hidden',
        },
        '@media (prefers-reduced-motion: reduce)': {
          animation: 'none',
          opacity: 0,
        },
      }}
    >
      <Box>{children}</Box>
    </Box>
  );
}

/** Keep a row mounted long enough to fade after it leaves the live list. */
export function useVanishingItems<T>(items: T[], idOf: (item: T) => string) {
  const cache = useRef(new Map<string, T>());
  const idOfRef = useRef(idOf);
  const itemsRef = useRef(items);
  idOfRef.current = idOf;
  itemsRef.current = items;
  for (const item of items) cache.current.set(idOf(item), item);

  const signature = items.map((item) => idOf(item)).join('\u0000');
  const [trackedSig, setTrackedSig] = useState(signature);
  const [order, setOrder] = useState<string[]>(() =>
    items.map((item) => idOf(item))
  );
  const [ghostIds, setGhostIds] = useState<string[]>([]);

  if (signature !== trackedSig) {
    const identify = idOfRef.current;
    const nextIds = items.map((item) => identify(item));
    const nextSet = new Set(nextIds);
    const departed = order.filter(
      (id) => !nextSet.has(id) && cache.current.has(id)
    );
    const nextGhosts = [
      ...ghostIds.filter((id) => !nextSet.has(id) && cache.current.has(id)),
      ...departed.filter((id) => !ghostIds.includes(id)),
    ];
    const seen = new Set<string>();
    const nextOrder: string[] = [];
    for (const id of [...order, ...nextIds]) {
      if (seen.has(id) || !cache.current.has(id)) continue;
      if (!nextSet.has(id) && !nextGhosts.includes(id)) continue;
      seen.add(id);
      nextOrder.push(id);
    }
    setTrackedSig(signature);
    setOrder(nextOrder);
    setGhostIds(nextGhosts);
  }

  useEffect(() => {
    if (ghostIds.length === 0) return;
    const pending = ghostIds.slice();
    const delay = prefersReducedMotion() ? 0 : VANISH_MS;
    const timer = window.setTimeout(() => {
      const live = new Set(
        itemsRef.current.map((item) => idOfRef.current(item))
      );
      setGhostIds((current) => current.filter((id) => !pending.includes(id)));
      setOrder((current) =>
        current.filter((id) => live.has(id) || !pending.includes(id))
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [ghostIds]);

  const ghostSet = new Set(ghostIds);
  const live = new Map(items.map((item) => [idOf(item), item]));
  return order.flatMap((id) => {
    const item = live.get(id) || cache.current.get(id);
    if (!item) return [];
    if (!live.has(id) && !ghostSet.has(id)) return [];
    return [{ item, vanishing: ghostSet.has(id) }];
  });
}

/** True for a short moment after `active` turns off. */
export function useDidTurnOff(active: boolean) {
  const previous = useRef(active);
  const [releasing, setReleasing] = useState(false);

  useEffect(() => {
    const wasOn = previous.current;
    previous.current = active;
    if (!wasOn || active || prefersReducedMotion()) return;
    setReleasing(true);
    const timer = window.setTimeout(() => setReleasing(false), 280);
    return () => window.clearTimeout(timer);
  }, [active]);

  return releasing;
}
