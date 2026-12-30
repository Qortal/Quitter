import { pageScrollTop, scrollPageToTop, setPageScrollTop } from './pageScroll';

/**
 * Where the reader was on each page. A page is saved as they leave it and put
 * back when they return with Back or Forward, however many pages later. A page
 * opened anew starts at its top.
 */

interface PlaceMark {
  /** The `data-feed-anchor` of a card that was on screen. */
  id: string;
  /** How far from the top of the screen it was. */
  y: number;
}

interface PagePlace {
  top: number;
  /** Best one first. A page's length changes as it loads; its cards tell. */
  marks: PlaceMark[];
  /** The card the reader opened, ringed when they come back. */
  opened: string;
}

export interface PageLocation {
  pathname: string;
  search?: string;
}

const MAX_PLACES = 60;
const MAX_MARKS = 8;
const STEP_MS = 40;
/** The page must hold still this long to count as back in place. */
const SETTLED_MS = 1200;
const GIVE_UP_MS = 12_000;
const RING_MS = 2000;

const places = new Map<string, PagePlace>();
let openedCard = '';
let keeping = false;
let stopWatchingReader: () => void = () => {};

/** Links that open something over Home, which stays as it is under them. */
const OVER_HOME = /^\/(?:rev|rev-reply|superlike)\/|^\/standard\/?$/;

export function isHomePath(pathname: string): boolean {
  return pathname === '/' || pathname === '' || OVER_HOME.test(pathname);
}

function placeKey({ pathname, search = '' }: PageLocation): string {
  if (isHomePath(pathname)) return '/';
  return `${pathname.replace(/\/+$/, '')}${search}`;
}

/** Cards of the page itself: not the hidden Home, nor the side panels. */
function shownCards(): { node: HTMLElement; id: string; rect: DOMRect }[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[data-feed-anchor]')
  ).flatMap((node) => {
    const id = node.getAttribute('data-feed-anchor') || '';
    const rect = node.getBoundingClientRect();
    if (!id || rect.height <= 0) return [];
    if (node.closest('[data-side-panel-content]')) return [];
    return [{ node, id, rect }];
  });
}

/** The next page is opened from this card. */
export function markOpenedCard(id: string): void {
  openedCard = id;
}

/** Saves where the page being left is. Its content must still be there. */
export function savePagePlace(location: PageLocation): void {
  if (typeof document === 'undefined') return;
  const opened = openedCard;
  openedCard = '';
  const screen = window.innerHeight || 0;
  const rank = ({ id, rect }: { id: string; rect: DOMRect }) =>
    id === opened ? 0 : rect.top >= 0 ? 1 : 2;
  const marks = shownCards()
    .filter(({ rect }) => rect.bottom > 0 && rect.top < screen)
    .sort((a, b) => rank(a) - rank(b) || a.rect.top - b.rect.top)
    .slice(0, MAX_MARKS)
    .map(({ id, rect }) => ({ id, y: rect.top }));
  const key = placeKey(location);
  places.delete(key);
  places.set(key, { top: pageScrollTop(), marks, opened });
  if (places.size > MAX_PLACES) {
    places.delete(places.keys().next().value as string);
  }
}

/** Without a location, every page's. */
export function forgetPagePlace(location?: PageLocation): void {
  if (location) places.delete(placeKey(location));
  else places.clear();
  openedCard = '';
  stopKeeping();
}

function stopKeeping() {
  keeping = false;
  stopWatchingReader();
  stopWatchingReader = () => {};
}

const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

/** The reader's own scroll, tap or key ends the keeping at once. */
function watchReader() {
  const onKey = (event: KeyboardEvent) => {
    if (SCROLL_KEYS.has(event.key)) stopKeeping();
  };
  const events = ['wheel', 'touchmove', 'pointerdown'] as const;
  for (const name of events) {
    window.addEventListener(name, stopKeeping, {
      passive: true,
      capture: true,
    });
  }
  window.addEventListener('keydown', onKey, true);
  stopWatchingReader = () => {
    for (const name of events) {
      window.removeEventListener(name, stopKeeping, { capture: true });
    }
    window.removeEventListener('keydown', onKey, true);
  };
}

/**
 * The page came back to where the reader left it, and they haven't moved
 * since. Pages that scroll to something as they open leave it alone then.
 */
export function pageKeepsItsPlace(): boolean {
  return keeping;
}

/**
 * Called as the page changes, before the new page's own effects run.
 * `back` is true for Back and Forward.
 */
export function beginPage(location: PageLocation, back: boolean): void {
  stopKeeping();
  if (!back || !places.has(placeKey(location))) return;
  keeping = true;
  watchReader();
}

function ring(node: HTMLElement): void {
  node.setAttribute('data-feed-return', 'true');
  window.setTimeout(() => node.removeAttribute('data-feed-return'), RING_MS);
}

/**
 * Puts a page begun with Back where it was, and holds it there while its
 * posts and pictures load. Returns a function that stops it.
 */
export function restorePagePlace(location: PageLocation): () => void {
  const place = keeping ? places.get(placeKey(location)) : undefined;
  if (!place) {
    scrollPageToTop('instant');
    return () => {};
  }
  let timer = 0;
  let opened = place.opened;
  let stillSince = Date.now();
  const giveUpAt = stillSince + GIVE_UP_MS;
  const step = () => {
    if (!keeping) return;
    const cards = shownCards();
    const cardOf = (id: string) => cards.find((card) => card.id === id);
    const mark = place.marks.find(({ id }) => cardOf(id));
    const current = pageScrollTop();
    const target = mark
      ? Math.max(0, current + cardOf(mark.id)!.rect.top - mark.y)
      : place.top;
    if (Math.abs(target - current) >= 1) {
      setPageScrollTop(target);
      stillSince = Date.now();
    }
    if (opened) {
      const card = cardOf(opened);
      if (card) {
        opened = '';
        ring(card.node);
      }
    }
    const now = Date.now();
    // Without its cards the page is still on its way; wait for them.
    const settled = Boolean(mark) || place.marks.length === 0;
    if ((settled && now - stillSince >= SETTLED_MS) || now >= giveUpAt) return;
    timer = window.setTimeout(step, STEP_MS);
  };
  step();
  return () => window.clearTimeout(timer);
}
