import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  backSwipeCloses,
  backSwipeShade,
  canBackSwipeFrom,
  edgeBackFrame,
  edgeBackProgress,
  markBackSwipeArrival,
  takeBackSwipeArrival,
} from '../../utils/pageSwipe';

const WIDTH = 390;

describe('backSwipeCloses', () => {
  it('closes a window slid a third of the way, as the side bar does', () => {
    expect(backSwipeCloses('slide', 150, 0, WIDTH)).toBe(true);
    expect(backSwipeCloses('slide', 100, 0, WIDTH)).toBe(false);
  });

  it('closes a window flicked to the right', () => {
    expect(backSwipeCloses('slide', 40, 0.6, WIDTH)).toBe(true);
    expect(backSwipeCloses('slide', 40, 0.1, WIDTH)).toBe(false);
  });

  it('keeps a window flung back toward where it was', () => {
    expect(backSwipeCloses('slide', 200, -0.8, WIDTH)).toBe(false);
  });

  it('never closes a window moved the other way', () => {
    expect(backSwipeCloses('slide', -200, -1, WIDTH)).toBe(false);
    expect(backSwipeCloses('edge', 200, 1, WIDTH)).toBe(false);
  });

  it('goes back sooner from the right edge, as Android does', () => {
    expect(backSwipeCloses('edge', -80, 0, WIDTH)).toBe(true);
    expect(backSwipeCloses('edge', -40, 0, WIDTH)).toBe(false);
    expect(backSwipeCloses('edge', -40, -0.6, WIDTH)).toBe(true);
    expect(backSwipeCloses('edge', -120, 0.8, WIDTH)).toBe(false);
  });
});

describe('edgeBackProgress', () => {
  it('runs from 0 to 1 across half the screen, coming in from the right', () => {
    expect(edgeBackProgress(0, WIDTH)).toBe(0);
    expect(edgeBackProgress(30, WIDTH)).toBe(0);
    expect(edgeBackProgress(-WIDTH / 4, WIDTH)).toBeCloseTo(0.5);
    expect(edgeBackProgress(-WIDTH, WIDTH)).toBe(1);
  });
});

describe('edgeBackFrame', () => {
  it('rests as it is before the finger moves', () => {
    expect(edgeBackFrame(0, WIDTH)).toEqual({ scale: 1, x: -0, y: 0 });
  });

  it('shrinks to nine tenths and leans toward the finger', () => {
    const frame = edgeBackFrame(1, WIDTH, 0);
    expect(frame.scale).toBeCloseTo(0.9);
    expect(frame.x).toBeLessThan(0);
    // Its left side stays a little way off the screen's edge.
    const left = (WIDTH * (1 - frame.scale)) / 2 + frame.x;
    expect(left).toBeCloseTo(8);
  });

  it('moves quickly at first, then gently', () => {
    const half = 1 - edgeBackFrame(0.5, WIDTH).scale;
    const full = 1 - edgeBackFrame(1, WIDTH).scale;
    expect(half).toBeGreaterThan(full / 2);
  });

  it('rides up and down with the finger a little', () => {
    expect(edgeBackFrame(1, WIDTH, 400).y).toBe(16);
    expect(edgeBackFrame(1, WIDTH, -400).y).toBe(-16);
    expect(edgeBackFrame(1, WIDTH, 50).y).toBeCloseTo(5);
  });
});

describe('backSwipeShade', () => {
  it('lightens as a sliding window uncovers more', () => {
    expect(backSwipeShade('slide', 0)).toBe(1);
    expect(backSwipeShade('slide', 0.5)).toBe(0.5);
    expect(backSwipeShade('slide', 2)).toBe(0);
  });

  it('stays dark behind a window shrinking from the edge', () => {
    expect(backSwipeShade('edge', 0.7)).toBe(1);
  });
});

describe('canBackSwipeFrom', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mount(html: string) {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
  }

  it('starts on plain content, buttons and links', () => {
    const root = mount(
      '<article><p id="text">Hi</p><button id="like">Like</button></article>'
    );
    expect(canBackSwipeFrom(root.querySelector('#text'), root, false)).toBe(
      true
    );
    expect(canBackSwipeFrom(root.querySelector('#like'), root, false)).toBe(
      true
    );
  });

  it('leaves fields, sliders and marked places alone, even at the edge', () => {
    const root = mount(`
      <input id="field" />
      <div role="slider"><span id="thumb"></span></div>
      <div data-no-swipe-back><span id="own"></span></div>
      <div data-no-tab-swipe><span id="calendar"></span></div>
      <div data-portrait-stage="true"><span id="stage"></span></div>
    `);
    for (const id of ['field', 'thumb', 'own', 'calendar', 'stage']) {
      expect(canBackSwipeFrom(root.querySelector(`#${id}`), root, true)).toBe(
        false
      );
    }
  });

  it('starts over players only from the screen edge', () => {
    const root = mount(
      '<video id="video"></video><div data-audio-player><span id="song"></span></div>'
    );
    for (const id of ['video', 'song']) {
      const target = root.querySelector(`#${id}`);
      expect(canBackSwipeFrom(target, root, false)).toBe(false);
      expect(canBackSwipeFrom(target, root, true)).toBe(true);
    }
  });

  it('leaves a row that scrolls sideways to itself', () => {
    const root = mount(
      '<div id="track" style="overflow-x: auto"><img id="choice" /></div>'
    );
    const track = root.querySelector('#track') as HTMLElement;
    Object.defineProperty(track, 'scrollWidth', { value: 600 });
    Object.defineProperty(track, 'clientWidth', { value: 300 });
    expect(canBackSwipeFrom(root.querySelector('#choice'), root, false)).toBe(
      false
    );
  });

  it('leaves a control that takes every touch gesture to itself', () => {
    const root = mount(
      '<div style="touch-action: none"><button id="score">4</button></div>'
    );
    expect(canBackSwipeFrom(root.querySelector('#score'), root, false)).toBe(
      false
    );
  });

  it('starts anywhere in a dialog that is itself the window', () => {
    const root = mount(
      '<p id="words">Hi</p><div role="dialog" id="inner"></div>'
    );
    root.setAttribute('role', 'dialog');
    expect(canBackSwipeFrom(root.querySelector('#words'), root, false)).toBe(
      true
    );
    // A dialog inside it still keeps its own gestures.
    expect(canBackSwipeFrom(root.querySelector('#inner'), root, false)).toBe(
      false
    );
  });

  it('starts on a header pinned to the screen', () => {
    // Settings and Discover pin their headers on a phone.
    const root = mount(
      '<header style="position: fixed"><span id="title">Settings</span></header>'
    );
    expect(canBackSwipeFrom(root.querySelector('#title'), root, false)).toBe(
      true
    );
  });
});

describe('back swipe arrival', () => {
  afterEach(() => {
    vi.useRealTimers();
    takeBackSwipeArrival();
  });

  it('is told once to the page that shows next', () => {
    expect(takeBackSwipeArrival()).toBe(false);
    markBackSwipeArrival();
    expect(takeBackSwipeArrival()).toBe(true);
    expect(takeBackSwipeArrival()).toBe(false);
  });

  it('is forgotten when no page showed soon after', () => {
    vi.useFakeTimers();
    markBackSwipeArrival();
    vi.advanceTimersByTime(2000);
    expect(takeBackSwipeArrival()).toBe(false);
  });
});
