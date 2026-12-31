import { useCallback, useEffect, useRef } from 'react';
import { isMobileGoClient } from '../utils/qdnMemoryCache';

declare const qortalRequest:
  | ((params: Record<string, unknown>) => Promise<unknown>)
  | undefined;

/** A view closing as another opens keeps GO full screen, without a flicker. */
export const QORTAL_FULL_SCREEN_RELEASE_MS = 150;

/**
 * How long after Torq lets go of full screen GO's answer to that is still
 * on its way. GO reports every end of full screen, Torq's own included.
 */
export const QORTAL_FULL_SCREEN_ECHO_MS = 500;

/**
 * Asks Qortal GO to show Torq full screen, with its own bars and the
 * phone's out of the way, or to bring them back. A GO (or Hub) that doesn't
 * know the request never answers it, so nothing waits for the reply.
 */
export function setQortalFullScreen(enabled: boolean): void {
  if (typeof qortalRequest !== 'function') return;
  try {
    void Promise.resolve(
      qortalRequest({ action: 'SET_FULL_SCREEN', enabled })
    ).catch(() => undefined);
  } catch {
    // Not inside Qortal after all.
  }
}

type Holder = { exit: () => void };

// Views can open over one another (a photo from inside a Rev or an
// article), so full screen ends only when the last of them closes, and
// GO's Back closes the newest first.
let holders: Holder[] = [];
let on = false;
let releaseTimer = 0;
let resumeFrame = 0;
let echoUntil = 0;
let listening = false;

function enable() {
  window.clearTimeout(releaseTimer);
  if (on) return;
  on = true;
  setQortalFullScreen(true);
}

function want(holder: Holder) {
  holders.push(holder);
  listen();
  enable();
}

function release(holder: Holder) {
  holders = holders.filter((entry) => entry !== holder);
  if (holders.length > 0) return;
  window.clearTimeout(releaseTimer);
  releaseTimer = window.setTimeout(() => {
    if (holders.length > 0 || !on) return;
    on = false;
    echoUntil = Date.now() + QORTAL_FULL_SCREEN_ECHO_MS;
    setQortalFullScreen(false);
  }, QORTAL_FULL_SCREEN_RELEASE_MS);
}

/**
 * Asks again once GO has ended full screen, on the next frame. A tab left
 * in GO paints no frames, so it asks only once it is on screen again;
 * asking while it is away would have GO end it straight back.
 */
function enableNextFrame() {
  window.cancelAnimationFrame(resumeFrame);
  resumeFrame = window.requestAnimationFrame(() => {
    if (holders.length > 0) enable();
  });
}

/** The view on screen still wants the whole screen after GO ended it. */
function resume(holder: Holder) {
  if (!holders.includes(holder)) holders.push(holder);
  enableNextFrame();
}

/**
 * Whether a message came from a window above Torq. GO holds Torq's frame
 * inside a frame of its own and posts from its page above that, so the
 * sender is not always Torq's direct parent. Torq itself and frames inside
 * it never count.
 */
function fromAncestor(source: MessageEventSource | null): boolean {
  let frame: Window | null = window;
  while (source && frame && frame !== window.top) {
    frame = frame.parent;
    if (frame === source) return true;
  }
  return false;
}

/**
 * GO ended full screen: Android Back, or the tab was left. The newest view
 * closes (or decides what to do), and the one under it gets the whole
 * screen back.
 */
function onGoMessage(event: MessageEvent) {
  if (!fromAncestor(event.source)) return;
  const data = event.data as {
    action?: string;
    payload?: { enabled?: boolean };
  } | null;
  if (data?.action !== 'FULL_SCREEN_CHANGED') return;
  if (data.payload?.enabled !== false) return;
  // Torq let go itself a moment ago, and a view may have asked again since:
  // this is GO answering that, not Back.
  const echo = Date.now() < echoUntil;
  echoUntil = 0;
  if (echo) return;
  // GO's bars are back, so the next view to ask has to say so again.
  on = false;
  const top = holders.pop();
  if (!top) return;
  if (holders.length > 0) enableNextFrame();
  top.exit();
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('message', onGoMessage);
}

/** Forget every view that asked. For tests. */
export function resetQortalFullScreen() {
  window.clearTimeout(releaseTimer);
  window.cancelAnimationFrame(resumeFrame);
  holders = [];
  on = false;
  echoUntil = 0;
}

/**
 * Full screen on a phone in Qortal GO while `active` (a Rev, an article, a
 * document, a photo or a video filling the app), and back after.
 *
 * Android Back in GO ends full screen first; `onExit` then closes the view,
 * as Back would. A view that stays open instead (to ask before throwing
 * work away) calls the returned function to have the whole screen again.
 */
export function useQortalFullScreen(
  active: boolean,
  onExit?: () => void
): () => void {
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const holderRef = useRef<Holder | null>(null);

  useEffect(() => {
    if (!active || !isMobileGoClient()) return;
    const holder: Holder = { exit: () => onExitRef.current?.() };
    holderRef.current = holder;
    want(holder);
    return () => {
      holderRef.current = null;
      release(holder);
    };
  }, [active]);

  return useCallback(() => {
    if (holderRef.current) resume(holderRef.current);
  }, []);
}
