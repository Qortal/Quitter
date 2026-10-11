import { playMotion, REV_EASE_OUT } from './revMotion';

/** How far the new tab's content comes in from, and how quickly. */
const ENTER_PX = 32;
const ENTER_MS = 220;

/**
 * The content of a tab just opened comes in from the side its tab lies on:
 * from the right for the next tab (1), from the left for the one before
 * (-1). Nothing is left on the element after, so a position: fixed child is
 * only held inside it for the moment it moves.
 */
export function playTabEnter(element: HTMLElement | null, direction: number) {
  if (!element || !direction) return;
  void playMotion(
    element,
    [
      {
        opacity: 0,
        transform: `translate3d(${Math.sign(direction) * ENTER_PX}px, 0, 0)`,
      },
      { opacity: 1, transform: 'none' },
    ],
    { duration: ENTER_MS, easing: REV_EASE_OUT }
  );
}
