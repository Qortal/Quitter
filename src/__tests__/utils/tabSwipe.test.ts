import { afterEach, describe, expect, it } from 'vitest';
import {
  canTabSwipeFrom,
  claimSwipe,
  insideSwipeBack,
  isSwipeClaimed,
  releaseSwipe,
  swipeArmed,
  swipeAxis,
  swipeFade,
  swipeOutcome,
  swipeShift,
} from '../../utils/tabSwipe';

const BOTH = { next: true, prev: true };

describe('swipeAxis', () => {
  it('waits for the finger to move', () => {
    expect(swipeAxis(4, 6)).toBeNull();
  });

  it('picks the way the finger mostly went', () => {
    expect(swipeAxis(30, 5)).toBe('x');
    expect(swipeAxis(-30, 12)).toBe('x');
    expect(swipeAxis(10, 30)).toBe('y');
    expect(swipeAxis(20, 20)).toBe('y');
  });
});

describe('swipeShift', () => {
  it('follows the finger all the way, up to the width', () => {
    expect(swipeShift(-40, true)).toBe(-40);
    expect(swipeShift(60, true, 390)).toBe(60);
    expect(swipeShift(-400, true, 390)).toBe(-390);
  });

  it('gives only a little where there is no tab', () => {
    expect(Math.abs(swipeShift(-40, false))).toBeLessThan(20);
    expect(Math.abs(swipeShift(-1000, false))).toBeLessThanOrEqual(28);
    expect(swipeShift(-1000, false)).toBeLessThan(0);
  });
});

describe('swipeFade', () => {
  it('fades a little as the content moves away', () => {
    expect(swipeFade(0, 390)).toBe(1);
    expect(swipeFade(-195, 390)).toBeCloseTo(0.75);
    expect(swipeFade(390, 390)).toBeCloseTo(0.5);
    expect(swipeFade(-800, 390)).toBeCloseTo(0.5);
  });
});

describe('swipeArmed', () => {
  it('is armed past a share of the width, either way', () => {
    expect(swipeArmed(-40, 390)).toBe(false);
    expect(swipeArmed(-90, 390)).toBe(true);
    expect(swipeArmed(90, 390)).toBe(true);
    // A narrow box still needs a real swipe.
    expect(swipeArmed(-50, 200)).toBe(false);
  });
});

describe('swipe claims', () => {
  it('holds a claim for one finger until it is released', () => {
    expect(isSwipeClaimed(7)).toBe(false);
    claimSwipe(7);
    expect(isSwipeClaimed(7)).toBe(true);
    expect(isSwipeClaimed(8)).toBe(false);
    releaseSwipe(7);
    expect(isSwipeClaimed(7)).toBe(false);
  });
});

describe('insideSwipeBack', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('finds a window that closes with a swipe around the node', () => {
    document.body.innerHTML =
      '<div data-swipe-back="on"><div id="inner"></div></div><div id="outside"></div>';
    expect(insideSwipeBack(document.getElementById('inner')!)).toBe(true);
    expect(insideSwipeBack(document.getElementById('outside')!)).toBe(false);
  });
});

describe('swipeOutcome', () => {
  it('opens the next tab after a long enough swipe left', () => {
    expect(swipeOutcome(-100, 0, 390, BOTH)).toBe(1);
    expect(swipeOutcome(100, 0, 390, BOTH)).toBe(-1);
  });

  it('stays after a short slow swipe', () => {
    expect(swipeOutcome(-40, -0.1, 390, BOTH)).toBe(0);
  });

  it('changes tab on a quick flick', () => {
    expect(swipeOutcome(-40, -0.8, 390, BOTH)).toBe(1);
    expect(swipeOutcome(40, 0.8, 390, BOTH)).toBe(-1);
  });

  it('stays when the finger was flung back', () => {
    expect(swipeOutcome(-120, 0.9, 390, BOTH)).toBe(0);
  });

  it('stays when there is no tab that way', () => {
    expect(swipeOutcome(-200, -1, 390, { next: false, prev: true })).toBe(0);
    expect(swipeOutcome(200, 1, 390, { next: true, prev: false })).toBe(0);
  });
});

describe('canTabSwipeFrom', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mount(html: string) {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
  }

  it('starts on a plain post', () => {
    const root = mount('<article><p id="text">Hello</p></article>');
    expect(canTabSwipeFrom(root.querySelector('#text'), root)).toBe(true);
  });

  it('leaves fields, sliders, players and marked places alone', () => {
    const root = mount(`
      <input id="field" />
      <div role="slider" id="slider"><span id="thumb"></span></div>
      <div data-no-tab-swipe><button id="day">1</button></div>
      <div data-audio-player><span id="audio"></span></div>
      <video id="video"></video>
    `);
    for (const id of ['field', 'thumb', 'day', 'audio', 'video']) {
      expect(canTabSwipeFrom(root.querySelector(`#${id}`), root)).toBe(false);
    }
  });

  it('leaves a row that scrolls sideways to itself', () => {
    const root = mount(
      '<div id="track" style="overflow-x: auto"><img id="choice" /></div>'
    );
    const track = root.querySelector('#track') as HTMLElement;
    Object.defineProperty(track, 'scrollWidth', { value: 600 });
    Object.defineProperty(track, 'clientWidth', { value: 300 });
    expect(canTabSwipeFrom(root.querySelector('#choice'), root)).toBe(false);
  });

  it('starts on a row that could scroll but has nothing more to show', () => {
    const root = mount(
      '<div id="track" style="overflow-x: auto"><img id="choice" /></div>'
    );
    expect(canTabSwipeFrom(root.querySelector('#choice'), root)).toBe(true);
  });

  it('leaves a control that takes every touch gesture to itself', () => {
    // The Subscreen rating row: you drag along it to pick a score.
    const root = mount(
      '<div style="touch-action: none"><button id="score">4</button></div>'
    );
    expect(canTabSwipeFrom(root.querySelector('#score'), root)).toBe(false);
  });

  it('starts where the page still scrolls up and down', () => {
    const root = mount(
      '<div style="touch-action: pan-y"><button id="like">Like</button></div>'
    );
    expect(canTabSwipeFrom(root.querySelector('#like'), root)).toBe(true);
  });

  it('leaves anything laid over the page alone', () => {
    const root = mount(
      '<div style="position: fixed"><span id="stage"></span></div>'
    );
    expect(canTabSwipeFrom(root.querySelector('#stage'), root)).toBe(false);
  });
});
