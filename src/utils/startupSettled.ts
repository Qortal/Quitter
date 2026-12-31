/**
 * Work an open can do without (trends, notifications, Revs for the top bar,
 * bookmarks, the pinned post, Hub alerts) waits here until the first page of
 * posts is in, then for an idle moment. Otherwise it shares the node, and the
 * browser's few connections to it, with the posts being shown.
 *
 * - Home says when its first fresh page is in. The last Home page shown from
 *   this device doesn't count: the fresh search is still on its way then.
 * - An open anywhere else, or leaving the page Torq opened on, doesn't wait:
 *   that page asked for its own things already.
 * - Nothing waits more than STARTUP_MAX_WAIT_MS from the start.
 */
import { resolveQdnBase } from './hubLocation';

export const STARTUP_MAX_WAIT_MS = 4000;
const IDLE_TIMEOUT_MS = 2000;

const now = () =>
  typeof performance === 'undefined' ? Date.now() : performance.now();

let startedAt = now();
let settled = false;
let fallback: ReturnType<typeof setTimeout> | null = null;
const waiting = new Set<() => void>();

type IdleWindow = {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout: number }
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/** Runs `task` at the browser's next idle moment. Returns a call-off. */
export function whenIdle(task: () => void): () => void {
  const { requestIdleCallback, cancelIdleCallback } = globalThis as IdleWindow;
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback?.(handle);
  }
  const timer = setTimeout(task, 0);
  return () => clearTimeout(timer);
}

/** Torq opened on Home (its own root), not on a profile, post or other page. */
export function opensOnHome(): boolean {
  if (typeof window === 'undefined') return false;
  const trim = (path: string) =>
    path.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  return trim(window.location.pathname) === trim(resolveQdnBase());
}

/** The first page is in, or the open moved on: what waits may run. */
export function markStartupSettled(): void {
  if (settled) return;
  settled = true;
  if (fallback !== null) clearTimeout(fallback);
  fallback = null;
  const ready = [...waiting];
  waiting.clear();
  ready.forEach((start) => start());
}

export function isStartupSettled(): boolean {
  return settled;
}

function armFallback() {
  if (settled || fallback !== null) return;
  fallback = setTimeout(
    markStartupSettled,
    Math.max(0, STARTUP_MAX_WAIT_MS - (now() - startedAt))
  );
}

/**
 * Runs `task` once the open has settled, at an idle moment, or at once when
 * it has settled already. Returns a function that calls it off.
 */
export function afterStartup(task: () => void): () => void {
  if (settled) {
    task();
    return () => undefined;
  }
  let done = false;
  let cancelIdle: (() => void) | null = null;
  const start = () => {
    cancelIdle = whenIdle(() => {
      if (done) return;
      done = true;
      task();
    });
  };
  waiting.add(start);
  armFallback();
  return () => {
    done = true;
    waiting.delete(start);
    cancelIdle?.();
  };
}

/** For tests: an app that has only just opened. */
export function resetStartupSettled(): void {
  startedAt = now();
  settled = false;
  waiting.clear();
  if (fallback !== null) clearTimeout(fallback);
  fallback = null;
}

if (typeof window !== 'undefined' && !opensOnHome()) markStartupSettled();
