import { useSyncExternalStore } from 'react';
import { pageScrollTop, subscribePageScroll } from './pageScroll';

/** Always shown this close to the top. */
export const SCROLL_CHROME_TOP_PX = 64;
/** Distance moved down in one go before the chrome hides. */
export const SCROLL_CHROME_HIDE_AFTER_PX = 28;
/** Distance moved up in one go before it comes back. */
export const SCROLL_CHROME_SHOW_AFTER_PX = 18;

export interface ScrollChromeState {
  hidden: boolean;
  /** Last scroll top seen. */
  top: number;
  /** Distance moved in the current direction (negative is up). */
  travel: number;
}

/**
 * One step of the hide-on-scroll rule. It adds up the distance moved in one
 * direction instead of comparing single frames, so a slow drag behaves the
 * same at 60Hz and 120Hz.
 */
export function stepScrollChrome(
  state: ScrollChromeState,
  top: number,
  viewportHeight: number
): ScrollChromeState {
  const diff = top - state.top;
  if (top <= SCROLL_CHROME_TOP_PX) {
    return { hidden: false, top, travel: 0 };
  }
  // Restores, glides and scroll anchoring jump far in one step. They are
  // not the reader moving, so they neither hide nor show anything.
  if (Math.abs(diff) > viewportHeight * 0.8) {
    return { hidden: state.hidden, top, travel: 0 };
  }
  if (diff === 0) return { ...state, top };
  const travel =
    Math.sign(diff) === Math.sign(state.travel) ? state.travel + diff : diff;
  if (!state.hidden && travel > SCROLL_CHROME_HIDE_AFTER_PX) {
    return { hidden: true, top, travel: 0 };
  }
  if (state.hidden && travel < -SCROLL_CHROME_SHOW_AFTER_PX) {
    return { hidden: false, top, travel: 0 };
  }
  return { hidden: state.hidden, top, travel };
}

let state: ScrollChromeState = { hidden: false, top: 0, travel: 0 };
const listeners = new Set<() => void>();
let stopListening: (() => void) | null = null;
let frame = 0;

function emit() {
  for (const listener of listeners) listener();
}

function update() {
  frame = 0;
  const next = stepScrollChrome(state, pageScrollTop(), window.innerHeight);
  const changed = next.hidden !== state.hidden || next.top !== state.top;
  state = next;
  if (changed) emit();
}

function onScroll() {
  if (frame) return;
  frame = window.requestAnimationFrame(update);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!stopListening) {
    state = { hidden: state.hidden, top: pageScrollTop(), travel: 0 };
    if (state.top <= SCROLL_CHROME_TOP_PX) state.hidden = false;
    stopListening = subscribePageScroll(onScroll);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size || !stopListening) return;
    stopListening();
    stopListening = null;
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
  };
}

/**
 * True while the reader is moving down the page. One shared listener feeds
 * every header and floating button, so they flip together and a flip only
 * re-renders the parts that move.
 */
export function useScrollChromeHidden(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => state.hidden,
    () => false
  );
}

/** True once the page is scrolled further than `px`. */
export function useScrolledPast(px: number): boolean {
  return useSyncExternalStore(
    subscribe,
    () => state.top > px,
    () => false
  );
}

/**
 * Bring the chrome back now, e.g. when a "new posts" pill is shown or a new
 * page opens. It counts from where the page is now, so a page just put back
 * far down (Home returning to the post it opened) does not read that jump as
 * the reader moving down and hide it again.
 */
export function revealScrollChrome(): void {
  const next = { hidden: false, top: pageScrollTop(), travel: 0 };
  const changed = next.hidden !== state.hidden || next.top !== state.top;
  state = next;
  if (changed) emit();
}

/** Tests only: forget the shared state. */
export function resetScrollChrome(): void {
  state = { hidden: false, top: 0, travel: 0 };
}
