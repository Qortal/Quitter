import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

const fetchFollowed = vi.hoisted(() => async () => [] as string[]);
vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => fetchFollowed,
}));

const found = vi.hoisted(() => ({
  suggestions: [] as string[],
  isSearching: false,
  search: vi.fn(),
  reset: vi.fn(),
}));
vi.mock('../../hooks/useMentionSearch', () => ({
  useMentionSearch: () => found,
}));

import { RevMentionPicker } from '../../components/revs/RevStickerTools';

function type(value: string) {
  const onPick = vi.fn();
  render(
    <ThemeProvider theme={createTheme()}>
      <RevMentionPicker onPick={onPick} onClose={vi.fn()} />
    </ThemeProvider>
  );
  const field = screen.getByLabelText('Search names');
  fireEvent.change(field, { target: { value } });
  return { field, onPick };
}

beforeEach(() => {
  found.suggestions = [];
  found.isSearching = false;
  found.search.mockReset();
});

describe('RevMentionPicker', () => {
  it('takes the whole name on Enter, not the letters typed', () => {
    found.suggestions = ['Alice Garden', 'Alicia'];
    const { field, onPick } = type('@ali');
    expect(found.search).toHaveBeenLastCalledWith('ali');
    expect(screen.queryByText(/^Mention @/)).toBeNull();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('Alice Garden');
  });

  it('writes the name as its owner does', () => {
    found.suggestions = ['Alice'];
    const { field, onPick } = type('alice');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('Alice');
  });

  it('waits for the names instead of placing half of one', () => {
    found.suggestions = ['Bob'];
    found.isSearching = true;
    const { field, onPick } = type('ali');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onPick).not.toHaveBeenCalled();
  });

  it('still takes a typed name when none was found', () => {
    const { field, onPick } = type('alice');
    expect(
      screen.getByRole('button', { name: /Mention @alice/ })
    ).toBeInTheDocument();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('alice');
  });
});
