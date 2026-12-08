import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  clearErrorLog,
  describeError,
  formatErrorDetails,
  getErrorLog,
  installErrorLog,
  recordError,
} from '../../utils/errorLog';
import { TORQ_VERSION } from '../../constants/version';

describe('errorLog', () => {
  beforeAll(() => {
    installErrorLog();
  });

  afterEach(() => {
    clearErrorLog();
    vi.useRealTimers();
    window.history.replaceState({}, '', '/');
  });

  it('keeps the message, the first lines of the stack, the time and the page', () => {
    window.history.replaceState({}, '', '/user/Mugician');
    const error = new TypeError('likes is not iterable');
    error.stack = [
      'TypeError: likes is not iterable',
      '    at countLikes (https://x/assets/index.js:1:10)',
      '    at Post (https://x/assets/index.js:2:20)',
      ...Array.from({ length: 10 }, (_, i) => `    at deeper${i} (x:1:1)`),
    ].join('\n');

    const entry = recordError(error, 'render');

    expect(entry).toMatchObject({
      source: 'render',
      route: '/user/Mugician',
      message: 'TypeError: likes is not iterable',
      count: 1,
    });
    expect(entry?.at).toBeGreaterThan(0);
    // The repeated message line goes; six frames stay.
    expect(entry?.stack?.split('\n')).toHaveLength(6);
    expect(entry?.stack?.split('\n')[0]).toBe(
      'at countLikes (https://x/assets/index.js:1:10)'
    );
  });

  it('leaves out the node’s /render/APP/Torq part of the page', () => {
    window.history.replaceState({}, '', '/render/APP/Torq/post/Alice/abc');
    expect(recordError(new Error('x'))?.route).toBe('/post/Alice/abc');
  });

  it('keeps only the last 20 errors', () => {
    for (let i = 0; i < 25; i += 1) recordError(new Error(`error ${i}`));
    const log = getErrorLog();
    expect(log).toHaveLength(20);
    expect(log[0].message).toBe('error 5');
    expect(log[19].message).toBe('error 24');
  });

  it('counts the same error repeating instead of filling the log', () => {
    vi.useFakeTimers();
    recordError('Fetch failed', 'promise');
    recordError('Fetch failed', 'promise');
    recordError('Fetch failed', 'promise');
    expect(getErrorLog()).toHaveLength(1);
    expect(getErrorLog()[0].count).toBe(3);

    // A minute later it is news again.
    vi.advanceTimersByTime(61_000);
    recordError('Fetch failed', 'promise');
    expect(getErrorLog()).toHaveLength(2);
  });

  it('keeps one Error object once, however often it is reported', () => {
    const error = new Error('boundary and page both saw this');
    recordError(error, 'render');
    expect(recordError(error, 'route')).toBeNull();
    expect(getErrorLog()).toHaveLength(1);
  });

  it('reads what Hub and promises reject with', () => {
    expect(describeError({ error: 'User declined request' }).message).toBe(
      'User declined request'
    );
    expect(describeError({ message: 'Timeout' }).message).toBe('Timeout');
    expect(describeError({ code: 7 }).message).toBe('{"code":7}');
    expect(describeError(undefined).message).toBe('undefined');
    expect(describeError('x'.repeat(900)).message).toHaveLength(500);
  });

  it('leaves out browser noise', () => {
    expect(
      recordError(
        'ResizeObserver loop completed with undelivered notifications.'
      )
    ).toBeNull();
    expect(recordError('Script error.')).toBeNull();
    expect(getErrorLog()).toHaveLength(0);
  });

  it('catches errors thrown where nothing else catches them', () => {
    const thrown = new Error('timer blew up');
    window.dispatchEvent(
      new ErrorEvent('error', { error: thrown, message: thrown.message })
    );
    window.dispatchEvent(
      new ErrorEvent('error', {
        message: 'Uncaught oops',
        filename: 'https://x/assets/index.js',
        lineno: 3,
        colno: 9,
      })
    );

    expect(getErrorLog().map((entry) => [entry.source, entry.message])).toEqual(
      [
        ['error', 'timer blew up'],
        ['error', 'Uncaught oops'],
      ]
    );
    expect(getErrorLog()[1].stack).toBe('https://x/assets/index.js:3:9');
  });

  it('catches promises that fail with no catch', () => {
    const event = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(event, 'reason', {
      value: { error: 'Name not found' },
    });
    window.dispatchEvent(event);

    expect(getErrorLog()).toEqual([
      expect.objectContaining({ source: 'promise', message: 'Name not found' }),
    ]);
  });

  it('copies the version, the page, the error on screen and the recent ones', () => {
    window.history.replaceState({}, '', '/user/Mugician');
    recordError(new Error('older'), 'promise');
    recordError(new Error('newer'), 'error');

    const text = formatErrorDetails(new Error('on screen'));

    expect(text).toContain(`Torq ${TORQ_VERSION}`);
    expect(text).toContain('Page: /user/Mugician');
    expect(text).toContain('This error:\non screen');
    expect(text).toContain('Recent errors (2, newest first):');
    expect(text.indexOf('newer')).toBeLessThan(text.indexOf('older'));
  });

  it('says so when there is nothing to copy', () => {
    expect(formatErrorDetails()).toContain('No errors kept.');
  });

  it('lists the errors for DevTools', () => {
    recordError(new Error('seen in DevTools'));
    const list = (window as unknown as { __torqErrors: { message: string }[] })
      .__torqErrors;
    expect(list.map((entry) => entry.message)).toEqual(['seen in DevTools']);
  });
});
