import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  afterStartup,
  isStartupSettled,
  markStartupSettled,
  resetStartupSettled,
  STARTUP_MAX_WAIT_MS,
} from '../../utils/startupSettled';

describe('startupSettled', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStartupSettled();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('holds work until the first page is in, then runs it when idle', () => {
    const task = vi.fn();
    afterStartup(task);

    vi.advanceTimersByTime(1000);
    expect(task).not.toHaveBeenCalled();

    markStartupSettled();
    expect(isStartupSettled()).toBe(true);
    // jsdom has no requestIdleCallback: the next turn stands in for it.
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('uses the browser idle callback when there is one', () => {
    const idle = vi.fn((callback: () => void) => {
      callback();
      return 1;
    });
    vi.stubGlobal('requestIdleCallback', idle);
    const task = vi.fn();
    afterStartup(task);

    markStartupSettled();
    expect(idle).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 2000,
    });
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('runs work at once once the open has settled', () => {
    markStartupSettled();
    const task = vi.fn();
    afterStartup(task);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('stops waiting after the longest wait', () => {
    const task = vi.fn();
    afterStartup(task);

    vi.advanceTimersByTime(STARTUP_MAX_WAIT_MS - 1);
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(isStartupSettled()).toBe(true);
    // A timer set while another runs is due a millisecond later.
    vi.runOnlyPendingTimers();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('drops work called off before it ran', () => {
    const waitingTask = vi.fn();
    const idleTask = vi.fn();
    const cancelWaiting = afterStartup(waitingTask);
    const cancelIdle = afterStartup(idleTask);

    cancelWaiting();
    markStartupSettled();
    cancelIdle();
    vi.advanceTimersByTime(STARTUP_MAX_WAIT_MS);

    expect(waitingTask).not.toHaveBeenCalled();
    expect(idleTask).not.toHaveBeenCalled();
  });

  it('runs each piece of work once', () => {
    const task = vi.fn();
    afterStartup(task);
    markStartupSettled();
    markStartupSettled();
    vi.advanceTimersByTime(STARTUP_MAX_WAIT_MS);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
