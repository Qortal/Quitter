import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(() => ({
    auth: { name: 'alice', address: 'Qme' },
    identifierOperations: {
      buildSearchPrefix: async (entity: string | null) => `P-${entity}-`,
      hashString: async (value: string) => `H${value}`,
    },
  })),
  ResourceListDisplay: ({
    listName,
    search,
  }: {
    listName: string;
    search: { identifier: string; names?: string[] };
  }) => (
    <div
      data-testid="group-posts"
      data-list={listName}
      data-identifier={search.identifier}
      data-names={(search.names || []).join(',')}
    />
  ),
  LoaderListStatus: {},
  EnumCollisionStrength: { HIGH: 14 },
}));

vi.mock('../../hooks/useCreatorRanks', () => ({
  useCreatorRanks: () => ({ creators: [], isLoading: false, error: null }),
}));

vi.mock('../../components/GroupInviteEmbed', () => ({
  InviteCard: ({ groupId }: { groupId: number }) => (
    <div data-testid="invite-card">group {groupId}</div>
  ),
}));

import { SearchPage } from '../../components/SearchPage';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  groupPostTimesAtom,
  postableGroupIdsAtom,
  privateGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../../state/global/profile';
import { composeSeedAtom } from '../../state/global/composeSeed';
import type { PrivateGroup } from '../../utils/privateGroups';

const group = (over: Partial<PrivateGroup>): PrivateGroup => ({
  groupId: 1,
  groupName: 'Book club',
  description: 'We read slowly.',
  owner: 'Qother',
  ownerName: 'Alice',
  memberCount: 5,
  ...over,
});

function renderGroups(path: string) {
  const store = createTestStore([
    [
      privateGroupsAtom,
      [
        group({}),
        group({ groupId: 3, groupName: 'Alice paid', memberCount: 1 }),
      ],
    ],
    [subscriptionGroupIdsAtom, [3]],
    [postableGroupIdsAtom, [1]],
    [groupPostTimesAtom, { 3: Date.now() - 2 * 60 * 60 * 1000 }],
  ]);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter initialEntries={[path]}>
          <SearchPage />
        </MemoryRouter>
      </ThemeProvider>
    </Wrapper>
  );
  return store;
}

describe("Discover's Groups tab", () => {
  it('lists your private groups, the ones with posts first', () => {
    renderGroups('/search/groups');

    expect(screen.getByRole('button', { name: /Groups/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    const rows = screen.getByTestId('private-groups').children;
    expect(rows[0]).toHaveTextContent('Alice paid');
    expect(rows[0]).toHaveTextContent('1 member · Subscription · last post 2h');
    expect(rows[1]).toHaveTextContent('Book club');
    expect(rows[1]).toHaveTextContent('5 members');
  });

  it("opens a group's posts, any member's, with a way to post there", async () => {
    const store = renderGroups('/search/groups');
    fireEvent.click(screen.getByText('Book club'));

    expect(await screen.findByTestId('private-group-page')).toHaveTextContent(
      'We read slowly.'
    );
    const list = await screen.findByTestId('group-posts');
    expect(list).toHaveAttribute('data-identifier', 'P-1-');
    expect(list).toHaveAttribute('data-names', '');

    fireEvent.click(screen.getByRole('button', { name: 'Post to this group' }));
    expect(store.get(composeSeedAtom)).toEqual({ groupId: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'All groups' }));
    expect(await screen.findByTestId('private-groups')).toBeInTheDocument();
  });

  it("shows only the owner's posts in a subscription group, and no Post button", async () => {
    renderGroups('/search/groups/3');

    const list = await screen.findByTestId('group-posts');
    expect(list).toHaveAttribute('data-names', 'Alice');
    expect(
      screen.queryByRole('button', { name: 'Post to this group' })
    ).toBeNull();
    expect(
      screen.getByText(/only its owner posts here, and only members read it/)
    ).toBeInTheDocument();
  });

  it('offers to join a group you are not in, with nothing of it to read', () => {
    renderGroups('/search/groups/99');

    expect(screen.getByTestId('invite-card')).toHaveTextContent('group 99');
    expect(
      screen.getByText(/Only members can read this group's posts/)
    ).toBeInTheDocument();
    expect(screen.queryByTestId('group-posts')).toBeNull();
  });
});
