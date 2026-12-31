/**
 * Feed windowing. A card far from the screen gives way to an empty box of
 * its height, and comes back as the reader nears it again. A long feed kept
 * every card it had loaded: 140 posts were 12,000 elements and 318 pictures.
 *
 * Two shared observers leave some slack, so a card at the edge doesn't come
 * and go with every small scroll: a card comes back once it is within NEAR
 * of the screen, and goes once it is further than FAR.
 */

/** A card comes back within one and a half screens. */
export const FEED_WINDOW_NEAR = '150%';
/** A card goes once it is more than three screens away. */
export const FEED_WINDOW_FAR = '300%';

/**
 * Where a card is: within NEAR (show it, and load what it shows), between
 * NEAR and FAR (leave it as it is), or beyond FAR (keep a box `height` tall
 * in its place).
 */
export type FeedWindowPlace = 'near' | 'middle' | 'far';
export type FeedWindowListener = (
  place: FeedWindowPlace,
  height: number
) => void;

/** A busy card (playing, typing, the app hidden) is looked at again then. */
export const FEED_WINDOW_RETRY_MS = 5000;

const listeners = new Map<Element, FeedWindowListener>();
/** Cards the last report put beyond FAR. */
const beyondFar = new Set<Element>();
const retrying = new Map<Element, ReturnType<typeof setTimeout>>();
let nearObserver: IntersectionObserver | null = null;
let farObserver: IntersectionObserver | null = null;
let observedRoot: Element | Document | null = null;

function isScroller(element: Element): boolean {
  return /(auto|scroll|overlay)/.test(getComputedStyle(element).overflowY);
}

/**
 * The page's scroller: the document, or #root when Hub or GO frames Torq on
 * a phone (#root is then the screen's height and scrolls). An observer on
 * the document would take #root for a clip and never see a card below it.
 * The first page scroll settles any guess.
 */
function guessScrollRoot(): Element | Document {
  const app = document.getElementById('root');
  if (!app || !isScroller(app)) return document;
  const framed = document.documentElement.classList.contains('torq-framed');
  const scrolls = app.scrollTop > 0 || app.scrollHeight > app.clientHeight + 1;
  return framed || scrolls ? app : document;
}

/** Something that has no place on screen (display: none) gets no say. */
function hasPlace(entry: IntersectionObserverEntry): boolean {
  const rect = entry.boundingClientRect;
  return !!rect && (rect.width > 0 || rect.height > 0);
}

/** A Hub tab hidden with display: none has no screen to be near. */
function rootHasPlace(entry: IntersectionObserverEntry): boolean {
  const bounds = entry.rootBounds;
  return !bounds || (bounds.width > 0 && bounds.height > 0);
}

function isTextEntry(element: Element): boolean {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return true;
  return element instanceof HTMLElement && element.isContentEditable;
}

/**
 * A card stays while it plays sound or video, is full screen, holds typing,
 * or asks to stay (`data-feed-keep`). Taking it away would stop or lose that.
 */
export function feedCardBusy(element: Element): boolean {
  const active = document.activeElement;
  if (active && element.contains(active) && isTextEntry(active)) return true;
  const fullscreen = document.fullscreenElement;
  if (fullscreen && element.contains(fullscreen)) return true;
  for (const media of element.querySelectorAll('video, audio')) {
    if (!(media as HTMLMediaElement).paused) return true;
  }
  return element.querySelector('[data-feed-keep]') !== null;
}

function onNear(entries: IntersectionObserverEntry[]) {
  for (const entry of entries) {
    if (!hasPlace(entry) || !rootHasPlace(entry)) continue;
    listeners.get(entry.target)?.(
      entry.isIntersecting ? 'near' : 'middle',
      entry.boundingClientRect.height
    );
  }
}

/** Lets a far card go, or looks again later while it is busy. */
function letGo(target: Element, height: number) {
  const listener = listeners.get(target);
  if (!listener || !beyondFar.has(target)) return;
  if (document.hidden || feedCardBusy(target)) {
    if (retrying.has(target)) return;
    retrying.set(
      target,
      setTimeout(() => {
        retrying.delete(target);
        letGo(target, target.getBoundingClientRect().height);
      }, FEED_WINDOW_RETRY_MS)
    );
    return;
  }
  listener('far', height);
}

function onFar(entries: IntersectionObserverEntry[]) {
  for (const entry of entries) {
    // Hidden, or in a hidden Hub tab: wait for a report that means something.
    if (!hasPlace(entry) || !rootHasPlace(entry)) continue;
    if (entry.isIntersecting) {
      beyondFar.delete(entry.target);
      continue;
    }
    beyondFar.add(entry.target);
    letGo(entry.target, entry.boundingClientRect.height);
  }
}

function makeObserver(
  callback: IntersectionObserverCallback,
  root: Element | Document,
  margin: string
): IntersectionObserver {
  // No scrollMargin: Chrome takes a percentage there as far too wide, and
  // cards 24 screens away counted as near.
  const rootMargin = `${margin} 0px`;
  try {
    return new IntersectionObserver(callback, { root, rootMargin });
  } catch {
    // An older engine without a document root: the screen it is, then.
    return new IntersectionObserver(callback, { rootMargin });
  }
}

function observeAll(root: Element | Document) {
  nearObserver?.disconnect();
  farObserver?.disconnect();
  observedRoot = root;
  // The new observers report every card again.
  beyondFar.clear();
  nearObserver = makeObserver(onNear, root, FEED_WINDOW_NEAR);
  farObserver = makeObserver(onFar, root, FEED_WINDOW_FAR);
  for (const element of listeners.keys()) {
    nearObserver.observe(element);
    farObserver.observe(element);
  }
}

/** Scroll events don't bubble: this listens in capture, for any scroller. */
function onPageScroll(event: Event) {
  const target = event.target;
  let root: Element | Document | null = null;
  if (target === document) root = document;
  else if (
    target instanceof Element &&
    (target === document.body || target.id === 'root')
  ) {
    root = target;
  }
  if (!root || root === observedRoot) return;
  if (root !== document) {
    const first = listeners.keys().next().value;
    if (!first || !root.contains(first)) return;
  }
  observeAll(root);
}

/**
 * Tells `listener` when `element` comes near the screen and when it goes
 * far from it. Without IntersectionObserver (tests, old engines) nothing is
 * ever far.
 */
export function watchFeedWindow(
  element: Element,
  listener: FeedWindowListener
): () => void {
  if (
    typeof IntersectionObserver === 'undefined' ||
    typeof document === 'undefined'
  ) {
    return () => {};
  }
  listeners.set(element, listener);
  if (!nearObserver || !farObserver) {
    document.addEventListener('scroll', onPageScroll, {
      capture: true,
      passive: true,
    });
    observeAll(guessScrollRoot());
  } else {
    nearObserver.observe(element);
    farObserver.observe(element);
  }
  return () => {
    if (listeners.get(element) !== listener) return;
    listeners.delete(element);
    beyondFar.delete(element);
    clearTimeout(retrying.get(element));
    retrying.delete(element);
    nearObserver?.unobserve(element);
    farObserver?.unobserve(element);
    if (listeners.size === 0) resetFeedWindow();
  };
}

/** Stops watching everything. */
export function resetFeedWindow() {
  listeners.clear();
  beyondFar.clear();
  for (const timer of retrying.values()) clearTimeout(timer);
  retrying.clear();
  nearObserver?.disconnect();
  farObserver?.disconnect();
  nearObserver = null;
  farObserver = null;
  observedRoot = null;
  if (typeof document !== 'undefined') {
    document.removeEventListener('scroll', onPageScroll, { capture: true });
  }
}
