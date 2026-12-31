import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  searchRevRowsByHashtag: vi.fn(),
  fetchRevDocument: vi.fn(async () => null),
}));

import { useGlobal } from 'qapp-core';
import { HashtagRevs } from '../../components/search/HashtagRevs';
import { revViewerAtom } from '../../state/global/revs';
import { hiddenUsersAtom } from '../../state/global/settings';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { searchRevRowsByHashtag, type RevRow } from '../../utils/revQdn';

const row = (name: string, identifier: string, created: number): RevRow => ({
  name,
  identifier,
  created,
});

// Newest first, as the search lists them.
const ROWS = [
  row('bob', 'b2', 4000),
  row('ann', 'a2', 3000),
  row('bob', 'b1', 2000),
  row('ann', 'a1', 1000),
];

function renderRevs({
  rows = ROWS,
  hidden = [],
}: { rows?: RevRow[]; hidden?: string[] } = {}) {
  vi.mocked(searchRevRowsByHashtag).mockResolvedValue(rows);
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'viewer' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const store = createTestStore();
  store.set(revViewerAtom, null);
  store.set(hiddenUsersAtom, hidden);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <HashtagRevs tag="sunset" />
      </ThemeProvider>
    </Wrapper>
  );
  return store;
}

const tileIds = () =>
  screen
    .getAllByTestId('rev-tile')
    .map((tile) => tile.getAttribute('data-identifier'));

describe('HashtagRevs', () => {
  beforeEach(() => {
    vi.mocked(searchRevRowsByHashtag).mockReset();
  });

  it('shows tagged Revs, newest first, each with its poster’s name', async () => {
    renderRevs();
    expect(await screen.findByTestId('hashtag-revs')).toBeInTheDocument();
    expect(searchRevRowsByHashtag).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'sunset'
    );
    expect(tileIds()).toEqual(['b2', 'a2', 'b1', 'a1']);
    expect(screen.getAllByTestId('rev-tile-author')[0]).toHaveTextContent(
      'bob'
    );
  });

  it('plays everyone’s tagged Revs from the one tapped', async () => {
    const store = renderRevs();
    await screen.findByTestId('hashtag-revs');
    fireEvent.click(
      screen
        .getAllByTestId('rev-tile')
        .find((tile) => tile.getAttribute('data-identifier') === 'a2')!
    );
    const request = store.get(revViewerAtom);
    expect(request).toMatchObject({ startName: 'ann', startIdentifier: 'a2' });
    expect(
      request?.people.map((person) => [
        person.name,
        person.revs.map((rev) => rev.identifier),
      ])
    ).toEqual([
      ['bob', ['b1', 'b2']],
      ['ann', ['a1', 'a2']],
    ]);
  });

  it('leaves out hidden people', async () => {
    renderRevs({ hidden: ['bob'] });
    await screen.findByTestId('hashtag-revs');
    expect(tileIds()).toEqual(['a2', 'a1']);
  });

  it('shows nothing when no Rev carries the tag', async () => {
    renderRevs({ rows: [] });
    await waitFor(() => expect(searchRevRowsByHashtag).toHaveBeenCalled());
    expect(screen.queryByTestId('hashtag-revs')).not.toBeInTheDocument();
  });

  it('shows two rows until asked for all', async () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      row('ann', `r${index}`, 10_000 - index)
    );
    renderRevs({ rows: many });
    await screen.findByTestId('hashtag-revs');
    expect(screen.getAllByTestId('rev-tile')).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    expect(screen.getAllByTestId('rev-tile')).toHaveLength(8);
  });
});
