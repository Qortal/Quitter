import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import {
  resetStaggeredMount,
  useStaggeredMount,
} from '../../hooks/useStaggeredMount';

/** A clock that only moves when a card renders in full. */
let clock = 0;

function Card({ id, deferred = true }: { id: number; deferred?: boolean }) {
  const ready = useStaggeredMount(deferred);
  if (ready) clock += 10;
  return <p>{ready ? `card ${id}` : `waiting ${id}`}</p>;
}

function readyCards() {
  return screen.queryAllByText(/^card \d+$/).map((el) => el.textContent);
}

describe('useStaggeredMount', () => {
  beforeEach(() => {
    resetStaggeredMount();
    clock = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders a card at once when it is not deferred', () => {
    render(<Card id={1} deferred={false} />);
    expect(screen.getByText('card 1')).toBeInTheDocument();
  });

  it('renders waiting cards in order, a few per task', async () => {
    vi.useFakeTimers();
    // Each card takes 10 ms, so two fit in one task's 12 ms budget.
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    render(
      <>
        {[1, 2, 3, 4, 5].map((id) => (
          <Card key={id} id={id} />
        ))}
      </>
    );
    expect(readyCards()).toEqual([]);

    await act(() => vi.advanceTimersToNextTimerAsync());
    expect(readyCards()).toEqual(['card 1', 'card 2']);

    await act(() => vi.advanceTimersToNextTimerAsync());
    expect(readyCards()).toEqual(['card 1', 'card 2', 'card 3', 'card 4']);

    await act(() => vi.advanceTimersToNextTimerAsync());
    expect(readyCards()).toHaveLength(5);
  });

  it('drops a card that goes away before its turn', async () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <>
        <Card key={1} id={1} />
        <Card key={2} id={2} />
      </>
    );
    rerender(<Card key={2} id={2} />);

    await act(() => vi.runAllTimersAsync());
    expect(readyCards()).toEqual(['card 2']);
  });
});
