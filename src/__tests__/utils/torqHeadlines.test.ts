import { describe, it, expect } from 'vitest';
import { DEFAULT_TORQ_HEADLINE } from '../../data/torqHeadlines';
import { headlinePool, nextTorqHeadline } from '../../utils/torqHeadlines';

describe('torq headlines', () => {
  it('weights the default headline more than a regular line', () => {
    const pool = headlinePool(['Force, applied off-center.', 'Unthrottled.'], {
      'Force, applied off-center.': 4,
    });
    expect(pool.filter((line) => line === DEFAULT_TORQ_HEADLINE)).toHaveLength(
      4
    );
    expect(pool.filter((line) => line === 'Unthrottled.')).toHaveLength(1);
  });

  it('picks a different headline than the current one', () => {
    const next = nextTorqHeadline('A', () => 0, ['A', 'B', 'C']);
    expect(next).toBe('B');
  });
});
