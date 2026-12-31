import { describe, it, expect } from 'vitest';
import { pollEndedLabel, summarizePollResults } from '../../utils/polls';

const options = [
  { id: 'a', text: 'Sunrise' },
  { id: 'b', text: 'Sunset' },
  { id: 'c', text: 'Noon' },
];

function summary(counts: Record<string, number>) {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return summarizePollResults(options, {
    shareOf: (id) => counts[id] || 0,
    countOf: (id) => counts[id] || 0,
    totalShare: total,
    voteCount: total,
  });
}

describe('summarizePollResults', () => {
  it('names the winner and its lead over the runner-up', () => {
    const result = summary({ a: 6, b: 3, c: 1 });
    expect(result?.winners.map((o) => o.text)).toEqual(['Sunrise']);
    expect(result?.winnerPercent).toBe(60);
    expect(result?.winnerVotes).toBe(6);
    expect(result?.runnerUp?.option.text).toBe('Sunset');
    expect(result?.lead).toBe(30);
    expect(result?.voteCount).toBe(10);
  });

  it('reports a tie with no lead', () => {
    const result = summary({ a: 2, b: 2, c: 1 });
    expect(result?.winners.map((o) => o.text)).toEqual(['Sunrise', 'Sunset']);
    expect(result?.runnerUp).toBeNull();
    expect(result?.lead).toBe(0);
  });

  it('has nothing to say about a poll nobody voted in', () => {
    expect(summary({})).toBeNull();
  });

  it('labels when the poll ended', () => {
    const now = new Date(2026, 10, 28).getTime();
    expect(pollEndedLabel(new Date(2026, 10, 26).getTime(), now)).toMatch(
      /^Ended .*26/
    );
    expect(pollEndedLabel(new Date(2025, 0, 3).getTime(), now)).toMatch(/2025/);
  });
});
