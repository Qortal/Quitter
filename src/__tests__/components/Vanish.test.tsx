import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVanishingItems } from '../../components/Vanish';

function Rows({ names }: { names: string[] }) {
  const rows = useVanishingItems(names, (name) => name);
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.item} data-vanishing={row.vanishing ? 'true' : 'false'}>
          {row.item}
        </li>
      ))}
    </ul>
  );
}

describe('useVanishingItems', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fades a removed row before it leaves', () => {
    vi.useFakeTimers();
    const view = render(<Rows names={['alice', 'bob']} />);
    view.rerender(<Rows names={['bob']} />);

    const alice = screen.getByText('alice');
    expect(alice).toHaveAttribute('data-vanishing', 'true');
    expect(screen.getByText('bob')).toHaveAttribute('data-vanishing', 'false');

    act(() => {
      vi.advanceTimersByTime(460);
    });
    expect(screen.queryByText('alice')).toBeNull();
    expect(screen.getByText('bob')).toBeInTheDocument();
  });
});
