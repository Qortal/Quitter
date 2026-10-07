import { describe, expect, it } from 'vitest';
import {
  clampPollEnd,
  formatPollDuration,
  pollEndBounds,
  pollEndFromParts,
  pollEndParts,
  snapUpToStep,
} from '../../utils/pollEnd';

const at = (...parts: [number, number, number, number, number, number?]) =>
  new Date(...(parts as [number, number, number, number, number])).getTime() +
  (parts[5] ?? 0) * 1000;

describe('poll end time', () => {
  it('rounds up to the next five minutes on the clock', () => {
    expect(snapUpToStep(at(2026, 9, 1, 12, 5))).toBe(at(2026, 9, 1, 12, 5));
    expect(snapUpToStep(at(2026, 9, 1, 12, 6))).toBe(at(2026, 9, 1, 12, 10));
    expect(snapUpToStep(at(2026, 9, 1, 12, 5, 1))).toBe(at(2026, 9, 1, 12, 10));
    expect(snapUpToStep(at(2026, 9, 1, 23, 58))).toBe(at(2026, 9, 2, 0, 0));
  });

  it('keeps the end at least five minutes away and at most 30 days out', () => {
    const now = at(2026, 9, 1, 12, 3);
    const { min, max } = pollEndBounds(now);
    expect(min).toBe(at(2026, 9, 1, 12, 10));
    expect(max).toBe(at(2026, 9, 31, 23, 55));
    expect(clampPollEnd(at(2026, 9, 1, 9, 0), now)).toBe(min);
    expect(clampPollEnd(at(2027, 0, 1, 0, 0), now)).toBe(max);
    expect(clampPollEnd(at(2026, 9, 3, 14, 31), now)).toBe(
      at(2026, 9, 3, 14, 35)
    );
  });

  it('turns an end time into wheel rows and back', () => {
    const now = at(2026, 9, 1, 12, 3);
    const end = at(2026, 9, 3, 14, 35);
    const parts = pollEndParts(end, now);
    expect(parts).toEqual({ day: 2, hour: 14, minute: 7 });
    expect(pollEndFromParts(parts, now)).toBe(end);
    expect(pollEndFromParts({ ...parts, day: 0, hour: 9 }, now)).toBe(
      at(2026, 9, 1, 9, 35)
    );
  });

  it('describes how long voting stays open', () => {
    const minute = 60_000;
    expect(formatPollDuration(45 * minute)).toBe('45 minutes');
    expect(formatPollDuration(60 * minute)).toBe('1 hour');
    expect(formatPollDuration(195 * minute)).toBe('3 hours 15 minutes');
    expect(formatPollDuration(26 * 60 * minute)).toBe('1 day 2 hours');
    expect(formatPollDuration(7 * 24 * 60 * minute)).toBe('7 days');
  });
});
