/** Window, document, body, or #root — Hub scrolls the framed app, not the window. */
export function pageScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  const root = document.getElementById('root');
  return Math.max(
    window.scrollY || 0,
    document.documentElement?.scrollTop || 0,
    document.body?.scrollTop || 0,
    root?.scrollTop || 0
  );
}

function nudgeScroller(start: HTMLElement, delta: number): boolean {
  const candidates: HTMLElement[] = [];
  let parent = start.parentElement;
  while (parent) {
    candidates.push(parent);
    parent = parent.parentElement;
  }
  if (document.scrollingElement instanceof HTMLElement) {
    candidates.push(document.scrollingElement);
  }
  candidates.push(document.documentElement, document.body);
  const root = document.getElementById('root');
  if (root) candidates.push(root);

  const seen = new Set<HTMLElement>();
  for (const node of candidates) {
    if (seen.has(node)) continue;
    seen.add(node);
    if (node.scrollHeight <= node.clientHeight + 1) continue;
    const before = node.scrollTop;
    node.scrollTop = before + delta;
    if (node.scrollTop !== before) return true;
  }
  const beforeY = window.scrollY || 0;
  window.scrollBy(0, delta);
  return (window.scrollY || 0) !== beforeY;
}

function viewportMiddleDelta(node: HTMLElement): number | null {
  const frame = visibleFrame();
  const frameHeight = Math.max(0, frame.bottom - frame.top);
  const rect = node.getBoundingClientRect();
  if (!frameHeight || rect.height < 8) return null;
  const focus =
    rect.height > frameHeight ? rect.top : rect.top + rect.height / 2;
  const target =
    rect.height > frameHeight ? frame.top + 12 : frame.top + frameHeight / 2;
  return focus - target;
}

function scrollerCandidates(start: HTMLElement): HTMLElement[] {
  const candidates: HTMLElement[] = [];
  let parent = start.parentElement;
  while (parent) {
    candidates.push(parent);
    parent = parent.parentElement;
  }
  if (document.scrollingElement instanceof HTMLElement) {
    candidates.push(document.scrollingElement);
  }
  const root = document.getElementById('root');
  if (root) candidates.push(root);
  candidates.push(document.documentElement, document.body);
  const seen = new Set<HTMLElement>();
  return candidates.filter((node) => {
    if (seen.has(node)) return false;
    seen.add(node);
    return true;
  });
}

function withInstantScroll<T>(run: () => T): T {
  const html = document.documentElement;
  const previous = html.style.scrollBehavior;
  html.style.scrollBehavior = 'auto';
  try {
    return run();
  } finally {
    html.style.scrollBehavior = previous;
  }
}

/** Move whichever container actually shifts this node, ignoring Hub's dummy scrollers. */
function jumpNodeBy(node: HTMLElement): boolean {
  return withInstantScroll(() => {
    try {
      node.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'auto',
      });
    } catch {
      /* jsdom */
    }
    let remaining = viewportMiddleDelta(node);
    if (remaining == null) return false;
    if (Math.abs(remaining) < 36) return true;

    for (const candidate of scrollerCandidates(node)) {
      if (candidate.scrollHeight <= candidate.clientHeight + 1) continue;
      const beforeTop = node.getBoundingClientRect().top;
      const before = candidate.scrollTop;
      candidate.scrollTop = before + remaining;
      const moved = Math.abs(node.getBoundingClientRect().top - beforeTop) > 1;
      if (!moved) {
        candidate.scrollTop = before;
        continue;
      }
      remaining = viewportMiddleDelta(node);
      return remaining != null && Math.abs(remaining) < 48;
    }

    const beforeY = window.scrollY || 0;
    window.scrollTo(0, beforeY + remaining);
    remaining = viewportMiddleDelta(node);
    return remaining != null && Math.abs(remaining) < 48;
  });
}

/**
 * Put a reply in the middle of the screen on desktop and phone.
 * Page smooth-scroll is suspended so Hub does not crawl, and only a scroller
 * that actually moves the card is changed.
 * Returns true when the reply is in view.
 */
export function glideElementToViewportMiddle(
  node: HTMLElement,
  _animate = true
): boolean {
  node.style.contentVisibility = 'visible';
  const delta = viewportMiddleDelta(node);
  if (delta != null && Math.abs(delta) < 36) return true;
  return jumpNodeBy(node);
}

function replyCard(focusId: string): HTMLElement | null {
  const byId = document.getElementById(`reply-${focusId}`);
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(focusId)
      : focusId.replace(/"/g, '\\"');
  const node = byId || document.querySelector(`[data-reply-id="${escaped}"]`);
  if (!(node instanceof HTMLElement)) return null;
  const card = node.querySelector('[data-feed-anchor]');
  return card instanceof HTMLElement ? card : node;
}

const USER_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

/**
 * Keep a notification reply in view.
 * Opening a post scrolls the page to the top after the thread effect, so the
 * first jump is repeated until the reply stays on screen. A wheel, touch, or
 * key scroll from the reader cancels the rest of those jumps.
 */
export function focusReplyOnPage(focusId: string): () => void {
  let stopped = false;
  let highlightStop = () => {};
  let programmaticUntil = 0;
  const timers: number[] = [];

  const finish = () => {
    if (stopped) return;
    stopped = true;
    timers.forEach((timer) => window.clearTimeout(timer));
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('wheel', onUserScroll);
    window.removeEventListener('touchmove', onUserScroll);
    window.removeEventListener('keydown', onKey);
  };

  function onUserScroll() {
    finish();
  }

  function onKey(event: KeyboardEvent) {
    if (USER_SCROLL_KEYS.has(event.key)) finish();
  }

  function onScroll() {
    if (Date.now() > programmaticUntil) finish();
  }

  const attempt = () => {
    if (stopped) return;
    const card = replyCard(focusId);
    if (!card) return;
    card.style.contentVisibility = 'visible';
    programmaticUntil = Date.now() + 80;
    const inView = glideElementToViewportMiddle(card);
    if (inView && !card.hasAttribute('data-feed-return')) {
      highlightStop();
      highlightStop = highlightArrivedPost(card);
    }
  };

  document.addEventListener('scroll', onScroll, {
    capture: true,
    passive: true,
  });
  window.addEventListener('wheel', onUserScroll, { passive: true });
  window.addEventListener('touchmove', onUserScroll, { passive: true });
  window.addEventListener('keydown', onKey);
  attempt();
  for (const delay of [0, 60, 180, 400, 900, 1600, 2800]) {
    timers.push(window.setTimeout(attempt, delay));
  }
  return () => {
    finish();
    highlightStop();
  };
}

const KEYBOARD_GAP = 12;
const KEYBOARD_OPEN_PX = 120;
const KEYBOARD_SNUG_PX = 48;

let fullestLayout = 0;
let fullestWidth = 0;

/** Test hook. A phone rotation resets this on its own. */
export function resetKeyboardPlacement(): void {
  fullestLayout = 0;
  fullestWidth = 0;
}

function keyboardFrame(): { top: number; bottom: number; open: boolean } {
  const layout =
    window.innerHeight || document.documentElement.clientHeight || 0;
  const width = window.innerWidth || 0;
  if (Math.abs(width - fullestWidth) > 80) {
    fullestLayout = layout;
    fullestWidth = width;
  } else if (layout > fullestLayout) {
    fullestLayout = layout;
  }
  fullestWidth = width;
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop || 0;
  const viewportHeight = viewport?.height || layout;
  const bottom = Math.min(layout, top + viewportHeight);
  const covered = Math.max(0, layout - bottom);
  const layoutShrunk = fullestLayout - layout > KEYBOARD_OPEN_PX;
  const visibleHeight = Math.max(0, bottom - top);
  const pannedForKeyboard =
    top > 80 && fullestLayout - visibleHeight > KEYBOARD_OPEN_PX;
  const open = covered > KEYBOARD_OPEN_PX || layoutShrunk || pannedForKeyboard;
  return { top, bottom, open };
}

/** Phone keyboard is covering the bottom of the layout viewport. */
export function isKeyboardOpen(): boolean {
  if (typeof window === 'undefined' || window.innerWidth > 1000) return false;
  return keyboardFrame().open;
}

export function subscribeKeyboardViewport(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', listener);
  viewport?.addEventListener('scroll', listener);
  window.addEventListener('resize', listener);
  return () => {
    viewport?.removeEventListener('resize', listener);
    viewport?.removeEventListener('scroll', listener);
    window.removeEventListener('resize', listener);
  };
}

function phoneChromeHeight(): number {
  if (window.innerWidth > 1000) return 0;
  const style = getComputedStyle(document.documentElement);
  const nav =
    parseFloat(style.getPropertyValue('--torq-mobile-nav-height')) || 0;
  const safe = parseFloat(style.getPropertyValue('--torq-safe-bottom')) || 0;
  return nav + safe;
}

function expectedKeyboardReserve(): number {
  const layout = window.innerHeight || 0;
  return Math.min(300, Math.round(layout * 0.38));
}

/**
 * How far to scroll so the composer sits in the band above the keyboard.
 * Positive moves the composer up. Negative snugs it down onto the keyboard.
 * Before the keyboard is measurable, `reserve` leaves a typical keyboard's worth
 * of room so the first scroll is not covered when the keys animate in late.
 */
export function composerKeyboardDelta(
  node: HTMLElement,
  options: { snug?: boolean; reserve?: boolean } = {}
): number | null {
  if (window.innerWidth > 1000) return 0;
  const snug = options.snug !== false;
  const reserve = options.reserve !== false;
  const frame = keyboardFrame();
  const chrome = frame.open
    ? 0
    : Math.max(phoneChromeHeight(), reserve ? expectedKeyboardReserve() : 0);
  const limitBottom = frame.bottom - chrome - KEYBOARD_GAP;
  const limitTop = frame.top + 8;
  const band = limitBottom - limitTop;
  const rect = node.getBoundingClientRect();
  if (band < 40 || rect.height < 8) return null;
  if (rect.bottom > limitBottom || rect.height > band) {
    return Math.round(rect.bottom - limitBottom);
  }
  if (rect.top < limitTop) return Math.round(rect.top - limitTop);
  if (!snug || !frame.open) return 0;
  const gap = limitBottom - rect.bottom;
  const maxDown = rect.top - limitTop;
  if (gap > KEYBOARD_SNUG_PX && maxDown > KEYBOARD_SNUG_PX) {
    return -Math.round(Math.min(gap, maxDown));
  }
  return 0;
}

function scrollNodeBy(node: HTMLElement, delta: number): boolean {
  return withInstantScroll(() => {
    for (const candidate of scrollerCandidates(node)) {
      if (candidate.scrollHeight <= candidate.clientHeight + 1) continue;
      const beforeTop = node.getBoundingClientRect().top;
      const before = candidate.scrollTop;
      const previous = candidate.style.scrollBehavior;
      candidate.style.scrollBehavior = 'auto';
      candidate.scrollTop = before + delta;
      candidate.style.scrollBehavior = previous;
      const moved = Math.abs(node.getBoundingClientRect().top - beforeTop) > 1;
      if (!moved) {
        candidate.scrollTop = before;
        continue;
      }
      return true;
    }
    const beforeY = window.scrollY || 0;
    window.scrollTo(0, beforeY + delta);
    return true;
  });
}

/** Scroll the composer into the open space above the phone keyboard. */
export function placeElementAboveKeyboard(
  node: HTMLElement,
  options: { snug?: boolean; reserve?: boolean } = {}
): boolean {
  node.style.contentVisibility = 'visible';
  node.style.scrollMarginBottom = options.reserve === false ? '12px' : '38vh';
  let placed = false;
  for (let pass = 0; pass < 3; pass += 1) {
    const delta = composerKeyboardDelta(node, options);
    if (delta == null) return false;
    if (Math.abs(delta) < 8) return true;
    const before = node.getBoundingClientRect().top;
    if (!scrollNodeBy(node, delta)) return placed;
    placed = true;
    if (Math.abs(node.getBoundingClientRect().top - before) < 1) return placed;
  }
  return placed;
}

/**
 * Keep a focused composer above the keyboard while it animates open.
 * A drag from the reader stops the timed nudges; a keyboard resize still lifts
 * the composer if the keys would cover it.
 */
export function holdElementAboveKeyboard(node: HTMLElement): () => void {
  let stopped = false;
  let userMoved = false;
  let seenKeyboard = false;
  const timers: number[] = [];
  const place = (fromKeyboard: boolean) => {
    if (stopped || !node.isConnected) return;
    if (userMoved && !fromKeyboard) return;
    if (keyboardFrame().open) seenKeyboard = true;
    placeElementAboveKeyboard(node, {
      snug: !userMoved,
      reserve: !seenKeyboard,
    });
  };
  const onResize = () => place(true);
  const onViewportScroll = () => {
    if (userMoved) return;
    place(true);
  };
  const onUser = () => {
    userMoved = true;
  };
  place(false);
  window.visualViewport?.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('scroll', onViewportScroll);
  window.addEventListener('resize', onResize);
  window.addEventListener('wheel', onUser, { passive: true });
  window.addEventListener('touchmove', onUser, { passive: true });
  for (const delay of [40, 120, 280, 520, 900]) {
    timers.push(window.setTimeout(() => place(false), delay));
  }
  return () => {
    stopped = true;
    timers.forEach((timer) => window.clearTimeout(timer));
    window.visualViewport?.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('scroll', onViewportScroll);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('wheel', onUser);
    window.removeEventListener('touchmove', onUser);
  };
}

/** Place an element in the vertical middle of the screen, including Hub's frame. */
export function scrollElementToViewportMiddle(node: HTMLElement): boolean {
  const html = document.documentElement;
  const previous = html.style.scrollBehavior;
  html.style.scrollBehavior = 'auto';
  try {
    node.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: 'auto',
    });
  } finally {
    html.style.scrollBehavior = previous;
  }
  const viewportHeight = window.innerHeight || html.clientHeight || 0;
  const rect = node.getBoundingClientRect();
  if (!viewportHeight || rect.height < 8) return false;
  const delta = rect.top + rect.height / 2 - viewportHeight / 2;
  if (Math.abs(delta) < 24) return true;
  const before = window.scrollY || document.documentElement.scrollTop || 0;
  window.scrollTo(0, before + delta);
  if (Math.abs((window.scrollY || 0) - before) < 1) nudgeScroller(node, delta);
  const next = node.getBoundingClientRect();
  return Math.abs(next.top + next.height / 2 - viewportHeight / 2) < 48;
}

const OPENED_REPLY_PAUSE_MS = 600;
const OPENED_REPLY_HOLD_MS = 5000;
const OPENED_REPLY_GLOW_MS = 3200;

/**
 * How far to scroll so an opened reply sits a quarter of the way down the
 * screen, with the end of what it answers showing above it. A reply taller
 * than most of the screen starts just under the header instead.
 */
function openedReplyDelta(node: HTMLElement): number {
  const frame = readingFrame();
  const height = frame.bottom - frame.top;
  const rect = node.getBoundingClientRect();
  const target =
    rect.height <= height * 0.7 ? frame.top + height * 0.25 : frame.top + 12;
  return rect.top - target;
}

/**
 * Show a reply opened under what it answers. The page starts at the first
 * post, then after a moment glides down to the reply, which glows for a few
 * seconds so the reader sees which one they opened. While the posts above it
 * load, the reply keeps its place. The reader's own wheel, touch, key or
 * click ends the moving at once; the glow still shows.
 * `watch` is the box whose growth would push the reply down.
 * Returns a function that stops it all and takes the glow off.
 */
export function presentOpenedReply(
  node: HTMLElement,
  watch: HTMLElement = node
): () => void {
  if (typeof window === 'undefined') return () => {};
  let moving = true;
  let holding = false;
  let frameId = 0;
  let glowTimer = 0;
  const timers: number[] = [];
  const inputs = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;

  const nudge = () => {
    const current = pageScrollTop();
    const next = Math.max(0, current + openedReplyDelta(node));
    if (Math.abs(next - current) >= 1) setPageScrollTop(next);
  };
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (moving && holding) nudge();
        });

  const glow = () => {
    if (glowTimer) return;
    node.setAttribute('data-reply-arrived', 'true');
    glowTimer = window.setTimeout(() => {
      node.removeAttribute('data-reply-arrived');
    }, OPENED_REPLY_GLOW_MS);
  };

  const halt = () => {
    if (!moving) return;
    moving = false;
    window.cancelAnimationFrame(frameId);
    timers.forEach((timer) => window.clearTimeout(timer));
    observer?.disconnect();
    for (const type of inputs) window.removeEventListener(type, interrupt);
  };
  function interrupt() {
    halt();
    glow();
  }

  const hold = () => {
    holding = true;
    nudge();
    glow();
    timers.push(window.setTimeout(halt, OPENED_REPLY_HOLD_MS));
  };

  const glide = () => {
    const start = pageScrollTop();
    const distance = openedReplyDelta(node);
    const reduce = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    )?.matches;
    if (distance <= 4 || reduce) {
      hold();
      return;
    }
    const duration = Math.min(900, Math.max(450, 300 + distance * 0.4));
    const began = performance.now();
    const step = (now: number) => {
      if (!moving) return;
      const t = Math.min(1, (now - began) / duration);
      // Aim at where the reply is now, in case a post above grew meanwhile.
      const end = pageScrollTop() + openedReplyDelta(node);
      setPageScrollTop(Math.max(0, start + (end - start) * easeOutCubic(t)));
      if (t < 1) frameId = window.requestAnimationFrame(step);
      else hold();
    };
    frameId = window.requestAnimationFrame(step);
  };

  observer?.observe(watch);
  for (const type of inputs) {
    window.addEventListener(type, interrupt, { passive: true });
  }
  // Already where it belongs (a short chain): glow now, no pause.
  if (openedReplyDelta(node) <= 4) hold();
  else timers.push(window.setTimeout(glide, OPENED_REPLY_PAUSE_MS));

  return () => {
    halt();
    window.clearTimeout(glowTimer);
    node.removeAttribute('data-reply-arrived');
  };
}

/** Put every page scroller at `top`, including the Hub frame. */
export function setPageScrollTop(top: number): void {
  if (typeof window === 'undefined') return;
  withInstantScroll(() => {
    window.scrollTo(0, top);
    if (document.documentElement) document.documentElement.scrollTop = top;
    if (document.body) document.body.scrollTop = top;
    const root = document.getElementById('root');
    if (root) root.scrollTop = top;
  });
}

/**
 * Put every page scroller back at the top, including the Hub frame. Framed
 * in Hub or GO the page scrolls inside #root, not the window.
 */
export function scrollPageToTop(behavior: ScrollBehavior = 'auto'): void {
  if (typeof window === 'undefined') return;
  // Handed straight to requestAnimationFrame, it gets a timestamp here.
  if (behavior === 'smooth' || behavior === 'instant') {
    window.scrollTo({ top: 0, left: 0, behavior });
  } else {
    window.scrollTo(0, 0);
  }
  if (document.documentElement) document.documentElement.scrollTop = 0;
  if (document.body) document.body.scrollTop = 0;
  const root = document.getElementById('root');
  if (root) root.scrollTop = 0;
}

const TOP_JUMP_SCREENS = 3;
const TOP_GLIDE_SCREENS = 1.5;
const TOP_GLIDE_MS = 420;
const TOP_SETTLE_MS = 900;

/**
 * Take the page all the way to the top, even from far down a long feed.
 * A native smooth scroll stops short there: posts above load and grow while
 * it runs, and the browser's scroll anchoring ends the animation part way.
 * This jumps to just above the top first (so the posts in between are not
 * all fetched), glides the rest reading the real position every frame, then
 * holds the top while late posts settle. The reader scrolling cancels it.
 * Returns a function that stops it.
 */
export function glidePageToTop(): () => void {
  if (typeof window === 'undefined') return () => {};
  let stopped = false;
  let frameId = 0;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(frameId);
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('keydown', onKey);
  };
  function onKey(event: KeyboardEvent) {
    if (USER_SCROLL_KEYS.has(event.key)) stop();
  }
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('keydown', onKey);

  const screen =
    window.innerHeight || document.documentElement.clientHeight || 800;
  const settle = () => {
    const settleUntil = performance.now() + TOP_SETTLE_MS;
    const hold = () => {
      if (stopped) return;
      if (pageScrollTop() > 1) setPageScrollTop(0);
      if (performance.now() >= settleUntil) {
        stop();
        return;
      }
      frameId = window.requestAnimationFrame(hold);
    };
    hold();
  };

  if (pageScrollTop() > screen * TOP_JUMP_SCREENS) {
    setPageScrollTop(Math.round(screen * TOP_GLIDE_SCREENS));
  }
  const reduce = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)'
  )?.matches;
  // A hidden page gets no animation frames: go straight there.
  const hidden = document.visibilityState === 'hidden';
  const start = pageScrollTop();
  if (reduce || hidden || start <= 1) {
    setPageScrollTop(0);
    if (hidden) stop();
    else settle();
    return stop;
  }

  const began = performance.now();
  const step = (now: number) => {
    if (stopped) return;
    const t = Math.min(1, (now - began) / TOP_GLIDE_MS);
    // Ease from wherever the page really is now, so a post growing above
    // the screen mid-glide cannot leave the page short of the top.
    const current = pageScrollTop();
    const planned = start * (1 - easeOutCubic(t));
    setPageScrollTop(t >= 1 ? 0 : Math.max(0, Math.min(current, planned)));
    if (t < 1) frameId = window.requestAnimationFrame(step);
    else settle();
  };
  frameId = window.requestAnimationFrame(step);
  return stop;
}

type RememberedFeed = {
  top: number;
  anchor: string;
};

let rememberedFeed: RememberedFeed | null = null;

/** Remember where the home feed was before opening a post. */
export function rememberFeedScroll(anchor = ''): void {
  const top = pageScrollTop();
  if (anchor) {
    rememberedFeed = { top, anchor };
    return;
  }
  if (rememberedFeed?.anchor) {
    rememberedFeed = { ...rememberedFeed, top };
    return;
  }
  if (top > 0) rememberedFeed = { top, anchor: '' };
}

export function clearRememberedFeedScroll(): void {
  rememberedFeed = null;
}

export function rememberedFeedScrollTop(): number | null {
  return rememberedFeed?.top ?? null;
}

function feedPostCard(anchor: string): HTMLElement | null {
  if (
    !anchor ||
    typeof CSS === 'undefined' ||
    typeof CSS.escape !== 'function'
  ) {
    return null;
  }
  const node = document.querySelector(
    `[data-feed-anchor="${CSS.escape(anchor)}"]`
  );
  return node instanceof HTMLElement ? node : null;
}

/** Visible band between the sticky feed header and the phone nav. */
function visibleFrame(): { top: number; bottom: number } {
  const height =
    window.innerHeight || document.documentElement.clientHeight || 0;
  let top = 0;
  const header = document.querySelector('[data-testid="feed-top-panel"]');
  if (
    header instanceof HTMLElement &&
    header.getAttribute('data-hidden') !== 'true'
  ) {
    top = header.getBoundingClientRect().height || 0;
  }
  let bottom = height;
  if (window.innerWidth <= 1000) {
    const style = getComputedStyle(document.documentElement);
    const nav =
      parseFloat(style.getPropertyValue('--torq-mobile-nav-height')) || 0;
    const safe = parseFloat(style.getPropertyValue('--torq-safe-bottom')) || 0;
    bottom = Math.max(top, height - nav - safe);
  }
  return { top, bottom };
}

/**
 * Move the opened post into the middle of the visible feed.
 * A post taller than the screen keeps its top just under the header.
 */
function centerOpenedPost(node: HTMLElement): boolean {
  const frame = visibleFrame();
  const rect = node.getBoundingClientRect();
  if (rect.height === 0 && rect.top === 0) return false;
  const frameHeight = Math.max(0, frame.bottom - frame.top);
  const frameMid = frame.top + frameHeight / 2;
  const focus =
    rect.height > frameHeight ? rect.top : rect.top + rect.height / 2;
  const target = rect.height > frameHeight ? frame.top + 8 : frameMid;
  const delta = focus - target;
  if (Math.abs(delta) < 12) return true;

  withInstantScroll(() => {
    const root = document.getElementById('root');
    if (root && root.scrollHeight > root.clientHeight + 1) {
      const before = root.scrollTop;
      root.scrollTop += delta;
      if (root.scrollTop !== before) return;
    }
    window.scrollBy(0, delta);
  });
  return true;
}

const RETURN_HIGHLIGHT_MS = 2000;

/** Blue ring on the post a notification or back-navigation just opened. */
export function highlightArrivedPost(node: HTMLElement): () => void {
  if (node.getAttribute('data-feed-return') === 'true') return () => {};
  node.setAttribute('data-feed-return', 'true');
  const fade = window.setTimeout(() => {
    node.removeAttribute('data-feed-return');
  }, RETURN_HIGHLIGHT_MS);
  return () => {
    window.clearTimeout(fade);
    node.removeAttribute('data-feed-return');
  };
}

/** Mark the post the reader just came back to. */
function presentReturnedPost(node: HTMLElement): number {
  node.setAttribute('data-feed-return', 'true');
  return window.setTimeout(() => {
    node.removeAttribute('data-feed-return');
  }, RETURN_HIGHLIGHT_MS);
}

/**
 * Put the home feed back on the post that was opened, in the middle of the
 * screen. The list can paint a moment after the route returns.
 */
export function settleRememberedFeedScroll(): () => void {
  const place = rememberedFeed;
  if (place == null || typeof window === 'undefined') return () => {};
  let tries = 0;
  let timer = 0;
  let fadeTimer = 0;
  let userAt = pageScrollTop();
  const finish = (card: HTMLElement | null) => {
    rememberedFeed = null;
    if (!card) return;
    fadeTimer = presentReturnedPost(card);
  };
  const tick = () => {
    const current = pageScrollTop();
    if (tries > 0 && Math.abs(current - userAt) > 80) {
      rememberedFeed = null;
      return;
    }
    const card = place.anchor ? feedPostCard(place.anchor) : null;
    if (card) {
      centerOpenedPost(card);
      finish(card);
      return;
    } else {
      if (tries === 0) setPageScrollTop(place.top);
      userAt = pageScrollTop();
      tries += 1;
      if ((place.top <= 0 || userAt >= place.top - 4) && !place.anchor) {
        finish(null);
        return;
      }
      if (tries > 60) {
        finish(null);
        return;
      }
    }
    timer = window.setTimeout(tick, 50);
  };
  tick();
  return () => {
    window.clearTimeout(timer);
    window.clearTimeout(fadeTimer);
  };
}

/**
 * Scroll does not bubble. Capture sees the body scroller in a Hub iframe
 * as well as a normal window scroll.
 */
export function subscribePageScroll(listener: () => void): () => void {
  document.addEventListener('scroll', listener, {
    capture: true,
    passive: true,
  });
  window.addEventListener('scroll', listener, { passive: true });
  return () => {
    document.removeEventListener('scroll', listener, { capture: true });
    window.removeEventListener('scroll', listener);
  };
}

function readingFrame(): { top: number; bottom: number } {
  const frame = visibleFrame();
  const header = document.querySelector('[data-post-page-header]');
  if (header instanceof HTMLElement) {
    const rect = header.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > frame.top) {
      frame.top = Math.min(frame.bottom, rect.bottom);
    }
  }
  return frame;
}

/** A page-level scroller, or an element the reader can scroll themselves. */
function userScrollable(node: HTMLElement): boolean {
  if (
    node === document.scrollingElement ||
    node === document.documentElement ||
    node === document.body ||
    node.id === 'root'
  ) {
    return true;
  }
  return /(auto|scroll|overlay)/.test(getComputedStyle(node).overflowY);
}

/**
 * The container that actually moves `node` when its scrollTop changes. An
 * opening Collapse clips with overflow hidden and would also move the node,
 * so only containers the reader can scroll count.
 */
function movingScroller(node: HTMLElement): HTMLElement | null {
  return withInstantScroll(() => {
    for (const candidate of scrollerCandidates(node)) {
      if (candidate.scrollHeight <= candidate.clientHeight + 1) continue;
      if (!userScrollable(candidate)) continue;
      const before = candidate.scrollTop;
      const beforeTop = node.getBoundingClientRect().top;
      candidate.scrollTop = before + 1;
      const moved =
        Math.abs(node.getBoundingClientRect().top - beforeTop) > 0.5;
      candidate.scrollTop = before;
      if (moved) return candidate;
    }
    return null;
  });
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Glide the page so content that just opened below the reader sits in the
 * middle of the screen: a block that fits is centred, a taller one starts a
 * third of the way down. Content already comfortably on screen does not move,
 * and the page never scrolls up. The reader scrolling cancels the glide.
 * Returns a function that stops it.
 */
export function glideRevealIntoView(
  first: HTMLElement,
  last: HTMLElement = first
): () => void {
  if (typeof window === 'undefined') return () => {};
  const frame = readingFrame();
  const height = frame.bottom - frame.top;
  const top = first.getBoundingClientRect().top;
  const bottom = last.getBoundingClientRect().bottom;
  if (height <= 0 || bottom <= top) return () => {};
  const margin = height * 0.12;
  if (top >= frame.top + margin && bottom <= frame.bottom - margin) {
    return () => {};
  }
  const block = bottom - top;
  const delta =
    block <= height * 0.7
      ? top + block / 2 - (frame.top + height / 2)
      : top - (frame.top + height / 3);
  if (delta <= 4) return () => {};

  const scroller = movingScroller(first);
  const read = () => (scroller ? scroller.scrollTop : window.scrollY || 0);
  const write = (value: number) =>
    withInstantScroll(() => {
      if (scroller) scroller.scrollTop = value;
      else window.scrollTo(0, value);
    });
  const start = read();
  const reduce = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)'
  )?.matches;
  if (reduce) {
    write(start + delta);
    return () => {};
  }

  const duration = Math.min(560, Math.max(300, 260 + delta * 0.35));
  let frameId = 0;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(frameId);
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('keydown', stop);
  };
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('keydown', stop);
  const began = performance.now();
  const step = (now: number) => {
    if (stopped) return;
    const t = Math.min(1, (now - began) / duration);
    write(start + delta * easeOutCubic(t));
    if (t < 1) frameId = window.requestAnimationFrame(step);
    else stop();
  };
  frameId = window.requestAnimationFrame(step);
  return stop;
}
