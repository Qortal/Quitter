import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearRememberedFeedScroll,
  composerKeyboardDelta,
  focusReplyOnPage,
  glideElementToViewportMiddle,
  glidePageToTop,
  glideRevealIntoView,
  holdElementAboveKeyboard,
  placeElementAboveKeyboard,
  presentOpenedReply,
  rememberFeedScroll,
  rememberedFeedScrollTop,
  resetKeyboardPlacement,
  scrollElementToViewportMiddle,
  scrollPageToTop,
  settleRememberedFeedScroll,
} from '../../utils/pageScroll';

describe('scrollPageToTop', () => {
  it('puts #root back at the top as well, where Hub and GO frames scroll', () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    root.scrollTop = 2472;
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    scrollPageToTop('instant');

    expect(root.scrollTop).toBe(0);
    expect(scrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: 'instant',
    });
    scrollTo.mockRestore();
    root.remove();
  });

  it('still works when requestAnimationFrame hands it a timestamp', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    (scrollPageToTop as (value: unknown) => void)(1912.824);

    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });
});

describe('scrollElementToViewportMiddle', () => {
  it('keeps a centered element where it is', () => {
    const node = document.createElement('div');
    node.scrollIntoView = vi.fn();
    node.getBoundingClientRect = () =>
      ({
        top: 380,
        height: 40,
        left: 0,
        right: 0,
        bottom: 420,
        width: 0,
        x: 0,
        y: 380,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

    scrollElementToViewportMiddle(node);

    expect(node.scrollIntoView).toHaveBeenCalledWith({
      block: 'center',
      inline: 'nearest',
      behavior: 'auto',
    });
    expect(scrollBy).not.toHaveBeenCalled();
    scrollBy.mockRestore();
  });

  it('jumps an off-screen reply toward the middle without smooth scrolling', () => {
    const node = document.createElement('div');
    node.scrollIntoView = vi.fn();
    node.getBoundingClientRect = () =>
      ({
        top: 900,
        height: 80,
        left: 0,
        right: 0,
        bottom: 980,
        width: 0,
        x: 0,
        y: 900,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 768,
    });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    expect(glideElementToViewportMiddle(node)).toBe(false);
    expect(node.scrollIntoView).toHaveBeenCalledWith({
      block: 'center',
      inline: 'nearest',
      behavior: 'auto',
    });
    expect(scrollTo).toHaveBeenCalled();
    scrollTo.mockRestore();
  });

  it('scrolls the reply again after the page is reset to the top', async () => {
    const node = document.createElement('div');
    node.id = 'reply-focus-1';
    node.scrollIntoView = vi.fn();
    node.getBoundingClientRect = () =>
      ({
        top: 900,
        height: 80,
        left: 0,
        right: 0,
        bottom: 980,
        width: 0,
        x: 0,
        y: 900,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    document.body.appendChild(node);
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 768,
    });

    const stop = focusReplyOnPage('focus-1');
    expect(node.scrollIntoView).toHaveBeenCalledTimes(1);
    vi.mocked(node.scrollIntoView).mockClear();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(node.scrollIntoView).toHaveBeenCalled();
    stop();
    node.remove();
  });

  it('stops following a reply when the reader scrolls', async () => {
    const node = document.createElement('div');
    node.id = 'reply-focus-2';
    node.scrollIntoView = vi.fn();
    node.getBoundingClientRect = () =>
      ({
        top: 900,
        height: 80,
        left: 0,
        right: 0,
        bottom: 980,
        width: 0,
        x: 0,
        y: 900,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    document.body.appendChild(node);
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 768,
    });

    const stop = focusReplyOnPage('focus-2');
    vi.mocked(node.scrollIntoView).mockClear();
    window.dispatchEvent(new Event('wheel'));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(node.scrollIntoView).not.toHaveBeenCalled();
    stop();
    node.remove();
  });
});

describe('remembered feed scroll', () => {
  it('puts the home feed back at the offset from before the post was opened', () => {
    clearRememberedFeedScroll();
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 640,
    });
    const scrollTo = vi
      .spyOn(window, 'scrollTo')
      .mockImplementation((_x, y) => {
        Object.defineProperty(window, 'scrollY', {
          configurable: true,
          value: y,
        });
      });

    rememberFeedScroll();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    settleRememberedFeedScroll();

    expect(scrollTo).toHaveBeenCalledWith(0, 640);
    expect(rememberedFeedScrollTop()).toBeNull();
    scrollTo.mockRestore();
    clearRememberedFeedScroll();
  });

  it('lands the opened post in the middle of the screen', () => {
    clearRememberedFeedScroll();
    const card = document.createElement('div');
    card.setAttribute('data-feed-anchor', 'post-1');
    const rect = {
      top: 600,
      height: 200,
      left: 0,
      right: 0,
      bottom: 800,
      width: 0,
      x: 0,
      y: 600,
      toJSON() {
        return {};
      },
    };
    card.getBoundingClientRect = () => rect as DOMRect;
    document.body.appendChild(card);
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

    rememberFeedScroll('post-1');
    const stop = settleRememberedFeedScroll();

    expect(scrollBy).toHaveBeenCalledWith(0, 300);
    stop();
    card.remove();
    scrollBy.mockRestore();
    clearRememberedFeedScroll();
  });

  it('highlights the returned post without moving the feed again', () => {
    clearRememberedFeedScroll();
    vi.useFakeTimers();
    const card = document.createElement('div');
    card.setAttribute('data-feed-anchor', 'post-2');
    card.getBoundingClientRect = () =>
      ({
        top: 300,
        height: 200,
        left: 0,
        right: 0,
        bottom: 500,
        width: 0,
        x: 0,
        y: 300,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    document.body.appendChild(card);
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 400,
    });
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

    rememberFeedScroll('post-2');
    const stop = settleRememberedFeedScroll();

    expect(card.getAttribute('data-feed-return')).toBe('true');
    expect(scrollBy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2000);
    expect(scrollBy).not.toHaveBeenCalled();
    expect(card.getAttribute('data-feed-return')).toBeNull();
    stop();
    card.remove();
    scrollBy.mockRestore();
    vi.useRealTimers();
    clearRememberedFeedScroll();
  });
});

function box(top: number, height: number): DOMRect {
  return {
    top,
    height,
    bottom: top + height,
    left: 0,
    right: 100,
    width: 100,
    x: 0,
    y: top,
    toJSON() {
      return {};
    },
  } as DOMRect;
}

function setPhoneFrame(
  innerHeight: number,
  viewportHeight = innerHeight,
  offsetTop = 0
) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 390,
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: innerHeight,
  });
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: {
      height: viewportHeight,
      offsetTop,
      width: 390,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
}

describe('composer above the keyboard', () => {
  beforeEach(() => {
    resetKeyboardPlacement();
  });

  it('lifts a composer the keyboard would cover', () => {
    setPhoneFrame(800, 430);
    const node = document.createElement('div');
    node.getBoundingClientRect = () => box(520, 180);

    expect(composerKeyboardDelta(node)).toBe(282);
  });

  it('leaves a composer that already sits just above the keyboard', () => {
    setPhoneFrame(800, 430);
    const node = document.createElement('div');
    node.getBoundingClientRect = () => box(220, 180);

    expect(composerKeyboardDelta(node)).toBe(0);
  });

  it('snugs a composer down when the open keyboard leaves a large gap', () => {
    setPhoneFrame(800, 430);
    const node = document.createElement('div');
    node.getBoundingClientRect = () => box(80, 160);

    expect(composerKeyboardDelta(node)).toBe(-72);
  });

  it('reserves room before the keyboard has opened', () => {
    setPhoneFrame(800, 800);
    const node = document.createElement('div');
    node.getBoundingClientRect = () => box(640, 180);

    expect(composerKeyboardDelta(node)).toBe(332);
  });

  it('treats a panned visual viewport as an open keyboard', () => {
    setPhoneFrame(800, 500, 300);
    const node = document.createElement('div');
    node.getBoundingClientRect = () => box(820, 180);

    expect(composerKeyboardDelta(node)).toBe(212);
  });

  it('does not reserve again after the layout viewport itself shrinks', () => {
    setPhoneFrame(800, 800);
    const node = document.createElement('div');
    node.getBoundingClientRect = () => box(40, 160);
    expect(composerKeyboardDelta(node)).toBe(0);

    setPhoneFrame(420, 420);
    node.getBoundingClientRect = () => box(520, 180);
    expect(composerKeyboardDelta(node)).toBe(292);
  });

  it('scrolls the page when the composer is below the keyboard', () => {
    setPhoneFrame(800, 430);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const node = document.createElement('div');
    node.getBoundingClientRect = () => box(520, 180);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    expect(placeElementAboveKeyboard(node)).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith(0, 282);
    scrollTo.mockRestore();
  });

  it('follows the keyboard as it opens and stops when the hold ends', () => {
    vi.useFakeTimers();
    resetKeyboardPlacement();
    const listeners = new Map<string, Set<() => void>>();
    const viewport = {
      height: 800,
      offsetTop: 0,
      width: 390,
      addEventListener(type: string, fn: () => void) {
        const set = listeners.get(type) ?? new Set<() => void>();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener(type: string, fn: () => void) {
        listeners.get(type)?.delete(fn);
      },
    };
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: viewport,
    });
    const node = document.createElement('div');
    let top = 640;
    node.getBoundingClientRect = () => box(top, 180);
    document.body.appendChild(node);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    const stop = holdElementAboveKeyboard(node);
    expect(scrollTo).toHaveBeenCalledWith(0, 332);

    viewport.height = 430;
    top = 520;
    scrollTo.mockClear();
    listeners.get('resize')?.forEach((fn) => fn());
    expect(scrollTo).toHaveBeenCalledWith(0, 282);

    scrollTo.mockClear();
    window.dispatchEvent(new Event('wheel'));
    vi.advanceTimersByTime(1000);
    expect(scrollTo).not.toHaveBeenCalled();

    stop();
    viewport.height = 360;
    top = 600;
    listeners.get('resize')?.forEach((fn) => fn());
    expect(scrollTo).not.toHaveBeenCalled();

    node.remove();
    scrollTo.mockRestore();
    vi.useRealTimers();
  });
});

describe('glideRevealIntoView', () => {
  const rect = (top: number, height: number) =>
    ({
      top,
      bottom: top + height,
      height,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: top,
      toJSON() {
        return {};
      },
    }) as DOMRect;

  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1400,
    });
  });

  it('eases newly shown replies from the bottom edge to the middle', () => {
    const first = document.createElement('div');
    const last = document.createElement('div');
    first.getBoundingClientRect = () => rect(700, 120);
    last.getBoundingClientRect = () => rect(820, 120);
    document.body.append(first, last);
    const frames: FrameRequestCallback[] = [];
    const raf = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    glideRevealIntoView(first, last);
    const start = performance.now();
    for (let step = 1; step <= 40 && frames.length; step += 1) {
      frames.shift()!(start + step * 20);
    }

    // The 240px block ends up centred: its middle (820) moves to 400.
    const targets = scrollTo.mock.calls.map((call) => call[1] as number);
    expect(targets.length).toBeGreaterThan(3);
    expect(targets[0]).toBeGreaterThan(0);
    expect(targets[0]).toBeLessThan(targets[targets.length - 1]);
    expect(targets[targets.length - 1]).toBeCloseTo(420, 0);
    raf.mockRestore();
    scrollTo.mockRestore();
    first.remove();
    last.remove();
  });

  it('leaves replies that are already comfortably on screen', () => {
    const first = document.createElement('div');
    first.getBoundingClientRect = () => rect(300, 120);
    document.body.append(first);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    glideRevealIntoView(first);

    expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockRestore();
    first.remove();
  });
});

describe('glidePageToTop', () => {
  let y = 0;
  let now = 0;
  let frames: FrameRequestCallback[] = [];
  const writes: number[] = [];

  const runFrames = (count: number, stepMs = 16, onFrame?: () => void) => {
    for (let i = 0; i < count && frames.length; i += 1) {
      now += stepMs;
      const due = frames;
      frames = [];
      onFrame?.();
      due.forEach((frame) => frame(now));
    }
  };

  beforeEach(() => {
    y = 0;
    now = 0;
    frames = [];
    writes.length = 0;
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => y,
    });
    vi.spyOn(window, 'scrollTo').mockImplementation(((
      x: number,
      top: number
    ) => {
      y = top;
      writes.push(top);
    }) as typeof window.scrollTo);
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => {
      frames.push(frame);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      frames = [];
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  it('jumps near the top first instead of passing every unfetched post', () => {
    y = 40_000;
    glidePageToTop();
    // 1.5 screens from the top, before any animation frame.
    expect(writes[0]).toBe(1200);
    runFrames(80);
    expect(y).toBe(0);
  });

  it('still reaches the top when posts above grow during the glide', () => {
    y = 2_000;
    glidePageToTop();
    let grew = 0;
    runFrames(80, 16, () => {
      // Scroll anchoring pushes the page down as posts above load.
      if (grew < 4 && y > 0) {
        y += 350;
        grew += 1;
      }
    });
    expect(grew).toBe(4);
    expect(y).toBe(0);
  });

  it('holds the top while late posts settle', () => {
    y = 900;
    glidePageToTop();
    runFrames(30);
    expect(y).toBe(0);
    y = 220; // a late post shifted the page after the glide ended
    runFrames(5);
    expect(y).toBe(0);
  });

  it('stops when the reader touches the screen', () => {
    y = 2_000;
    glidePageToTop();
    runFrames(3);
    const stoppedAt = y;
    expect(stoppedAt).toBeGreaterThan(0);
    window.dispatchEvent(new Event('touchstart'));
    runFrames(40);
    expect(y).toBe(stoppedAt);
  });
});

describe('presentOpenedReply', () => {
  const rect = (top: number, height: number) =>
    ({
      top,
      bottom: top + height,
      height,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: top,
      toJSON() {
        return {};
      },
    }) as DOMRect;

  let frames: FrameRequestCallback[];

  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1400,
    });
    frames = [];
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // The reply moves up the screen as the page scrolls down.
  const at = (top: number, height: number) => () =>
    rect(top - document.documentElement.scrollTop, height);

  const runFrames = () => {
    const start = performance.now();
    for (let step = 1; step <= 80 && frames.length; step += 1) {
      frames.shift()!(start + step * 20);
    }
  };

  it('waits at the first post, glides down to the reply, then makes it glow', () => {
    const reply = document.createElement('div');
    reply.getBoundingClientRect = at(900, 200);
    document.body.append(reply);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    const stop = presentOpenedReply(reply);
    vi.advanceTimersByTime(300);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(reply.hasAttribute('data-reply-arrived')).toBe(false);

    vi.advanceTimersByTime(400);
    runFrames();

    // The reply's top (900) ends a quarter down the 800px screen (200).
    const targets = scrollTo.mock.calls.map((call) => call[1] as number);
    expect(targets.length).toBeGreaterThan(3);
    expect(targets[0]).toBeLessThan(targets[targets.length - 1]);
    expect(targets[targets.length - 1]).toBeCloseTo(700, 0);
    expect(reply.getAttribute('data-reply-arrived')).toBe('true');

    vi.advanceTimersByTime(4000);
    expect(reply.hasAttribute('data-reply-arrived')).toBe(false);
    stop();
    reply.remove();
  });

  it('glows at once without moving when the reply is already in place', () => {
    const reply = document.createElement('div');
    reply.getBoundingClientRect = at(150, 200);
    document.body.append(reply);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    const stop = presentOpenedReply(reply);
    expect(reply.getAttribute('data-reply-arrived')).toBe('true');
    vi.advanceTimersByTime(1000);
    runFrames();
    expect(scrollTo).not.toHaveBeenCalled();
    stop();
    reply.remove();
  });

  it('stops moving when the reader scrolls, and still glows', () => {
    const reply = document.createElement('div');
    reply.getBoundingClientRect = at(900, 200);
    document.body.append(reply);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    const stop = presentOpenedReply(reply);
    window.dispatchEvent(new Event('wheel'));
    vi.advanceTimersByTime(1000);
    runFrames();

    expect(scrollTo).not.toHaveBeenCalled();
    expect(reply.getAttribute('data-reply-arrived')).toBe('true');
    stop();
    expect(reply.hasAttribute('data-reply-arrived')).toBe(false);
    reply.remove();
  });
});
