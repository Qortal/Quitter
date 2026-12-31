import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Time each task may spend upgrading waiting cards before the browser gets a
 * turn. A page of feed posts rendered in one go is a 200-300 ms task that
 * stalls scrolling.
 */
export const STAGGER_BUDGET_MS = 12;

const waiting: Array<() => void> = [];
let scheduled = false;

function drain() {
  scheduled = false;
  const started = performance.now();
  // At least one card per task, so a slow card cannot stall the rest.
  do {
    const next = waiting.shift();
    if (!next) return;
    flushSync(next);
  } while (performance.now() - started < STAGGER_BUDGET_MS);
  if (waiting.length) schedule();
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(drain, 0);
}

export function resetStaggeredMount() {
  waiting.length = 0;
  scheduled = false;
}

/**
 * False until this card's turn comes, when `deferred`; true at once otherwise.
 * Waiting cards render in the order they mounted, a few per task.
 */
export function useStaggeredMount(deferred: boolean): boolean {
  const [ready, setReady] = useState(!deferred);

  useEffect(() => {
    if (ready) return;
    const turn = () => setReady(true);
    waiting.push(turn);
    schedule();
    return () => {
      const index = waiting.indexOf(turn);
      if (index !== -1) waiting.splice(index, 1);
    };
  }, [ready]);

  return ready;
}
