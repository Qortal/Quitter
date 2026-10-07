import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canAnimate,
  playMotion,
  prefersReducedMotion,
  releaseTiming,
  stopMotion,
} from '../../utils/revMotion';

function fakeAnimation(finished: Promise<unknown>) {
  return {
    finished,
    cancel: vi.fn(),
    commitStyles: vi.fn(),
  };
}

describe('revMotion', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does nothing without an element', async () => {
    expect(await playMotion(null, [{ opacity: 0 }], { duration: 10 })).toBe(
      false
    );
  });

  it('skips straight to the end where animation is unavailable', async () => {
    const element = document.createElement('div');
    expect(canAnimate(element)).toBe(false);
    const done = await playMotion(
      element,
      [{ opacity: 0 }, { opacity: 0.5, transform: 'translateY(10px)' }],
      { duration: 200, commit: true }
    );
    expect(done).toBe(true);
    expect(element.style.opacity).toBe('0.5');
    expect(element.style.transform).toBe('translateY(10px)');
  });

  it('leaves the style alone when not asked to keep the end', async () => {
    const element = document.createElement('div');
    await playMotion(element, [{ opacity: 0 }, { opacity: 0.5 }], {
      duration: 200,
    });
    expect(element.style.opacity).toBe('');
  });

  it('plays, keeps the last frame, and lets go of the animation', async () => {
    const element = document.createElement('div');
    const animation = fakeAnimation(Promise.resolve());
    element.animate = vi.fn(() => animation as unknown as Animation);
    const done = await playMotion(
      element,
      [{ transform: 'scale(0.9)' }, { transform: 'scale(1)' }],
      { duration: 200, easing: 'ease-out', commit: true }
    );
    expect(done).toBe(true);
    expect(element.animate).toHaveBeenCalledWith(
      [{ transform: 'scale(0.9)' }, { transform: 'scale(1)' }],
      { fill: 'forwards', duration: 200, easing: 'ease-out' }
    );
    expect(element.style.transform).toBe('scale(1)');
    expect(animation.cancel).toHaveBeenCalled();
  });

  it('reports a motion cut short by a newer one', async () => {
    const element = document.createElement('div');
    element.animate = vi.fn(
      () =>
        fakeAnimation(
          Promise.reject(new DOMException('Aborted', 'AbortError'))
        ) as unknown as Animation
    );
    expect(
      await playMotion(element, [{ opacity: 1 }], {
        duration: 200,
        commit: true,
      })
    ).toBe(false);
    expect(element.style.opacity).toBe('');
  });

  it('respects reduced motion', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true }) as unknown as MediaQueryList)
    );
    const element = document.createElement('div');
    element.animate = vi.fn();
    expect(prefersReducedMotion()).toBe(true);
    expect(canAnimate(element)).toBe(false);
    await playMotion(element, [{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
    });
    expect(element.animate).not.toHaveBeenCalled();
  });

  it('stops whatever is moving an element where it is', () => {
    const element = document.createElement('div');
    const animation = fakeAnimation(new Promise(() => undefined));
    element.getAnimations = vi.fn(() => [animation] as unknown as Animation[]);
    stopMotion(element);
    expect(animation.commitStyles).toHaveBeenCalled();
    expect(animation.cancel).toHaveBeenCalled();
  });
});

describe('releaseTiming', () => {
  /** How fast a cubic-bezier timing starts, in px/ms, over `distance`. */
  function startSpeed(
    { duration, easing }: { duration: number; easing: string },
    distance: number
  ) {
    const [x1, y1] = easing
      .slice('cubic-bezier('.length, -1)
      .split(',')
      .map(Number);
    return ((y1 / x1) * distance) / duration;
  }

  it('carries a flick on at the speed the finger let go', () => {
    const timing = releaseTiming(250, 3);
    expect(timing).toEqual({
      duration: 250,
      easing: 'cubic-bezier(0.2, 0.6, 0.35, 1)',
    });
    expect(startSpeed(timing, 250)).toBeCloseTo(3);
  });

  it('matches a slow release too, over the longest time', () => {
    const timing = releaseTiming(250, 0.5);
    expect(timing.duration).toBe(260);
    expect(startSpeed(timing, 250)).toBeCloseTo(0.5, 2);
  });

  it('starts from rest when the finger had stopped or turned back', () => {
    for (const speed of [0, -1]) {
      expect(releaseTiming(250, speed)).toEqual({
        duration: 260,
        easing: 'cubic-bezier(0.2, 0, 0.35, 1)',
      });
    }
  });

  it('keeps a very quick flick from ending too abruptly', () => {
    const timing = releaseTiming(250, 8);
    expect(timing.duration).toBe(140);
    expect(startSpeed(timing, 250)).toBeCloseTo(8, 1);
    expect(releaseTiming(250, 8, { min: 180 }).duration).toBe(180);
  });
});
