import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onMinuteTick } from '../../utils/minuteTicker';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('minuteTicker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (document as { hidden?: boolean }).hidden;
  });

  it('runs one timer however many listen', () => {
    const setInterval = vi.spyOn(globalThis, 'setInterval');
    const listeners = Array.from({ length: 20 }, () => vi.fn());
    const stops = listeners.map((listener) => onMinuteTick(listener));

    expect(setInterval).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    listeners.forEach((listener) => expect(listener).toHaveBeenCalledTimes(1));

    stops.forEach((stop) => stop());
    vi.advanceTimersByTime(60_000);
    listeners.forEach((listener) => expect(listener).toHaveBeenCalledTimes(1));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops while Torq is hidden and ticks once it is back', () => {
    const listener = vi.fn();
    const stop = onMinuteTick(listener);

    setHidden(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5 * 60_000);
    expect(listener).not.toHaveBeenCalled();

    setHidden(false);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('does not start while Torq is hidden', () => {
    setHidden(true);
    const listener = vi.fn();
    const stop = onMinuteTick(listener);
    expect(vi.getTimerCount()).toBe(0);
    stop();
    setHidden(false);
    // Nobody listens any more: nothing runs.
    expect(listener).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores a second stop', () => {
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = onMinuteTick(first);
    const stopSecond = onMinuteTick(second);
    stopFirst();
    stopFirst();
    vi.advanceTimersByTime(60_000);
    expect(second).toHaveBeenCalledTimes(1);
    stopSecond();
  });
});
