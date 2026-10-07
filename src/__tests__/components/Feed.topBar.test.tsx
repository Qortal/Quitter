import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { LoaderListStatus } from 'qapp-core';
import { Feed } from '../../components/Feed';
import { followedUsersAtom } from '../../state/global/follows';
import { feedFilterPreferencesAtom } from '../../state/global/profile';
import { revsHiddenAtom } from '../../state/global/settings';
import { resetScrollChrome } from '../../utils/scrollChrome';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const { globalState, list, follows } = vi.hoisted(() => {
  const identifierOperations = {
    buildSearchPrefix: async (entity: string, parent: string | null) =>
      `${entity}-${parent ?? ''}`,
    hashString: async (value: string) => `hash-${value}`,
  };
  return {
    globalState: {
      identifierOperations,
      auth: { name: 'alice', address: 'Qalice' },
      lists: { addNewResources: () => {} },
    },
    list: { renders: 0, status: 'NO_RESULTS' as string },
    follows: { names: [] as string[] },
  };
});

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14 },
  useGlobal: () => globalState,
  ResourceListDisplay: ({
    listName,
    loaderList,
  }: {
    listName: string;
    loaderList: (status: LoaderListStatus) => React.ReactNode;
  }) => {
    list.renders += 1;
    return (
      <div data-testid={`list-${listName}`}>
        {loaderList(list.status as LoaderListStatus)}
      </div>
    );
  },
}));

vi.mock('../../hooks/useFollowingListDB', () => {
  const fetchNames = async () => follows.names;
  return { useFollowedNamesDB: () => fetchNames };
});

vi.mock('../../components/NewPostInput', () => ({
  NewPostInput: () => null,
}));
vi.mock('../../components/TrendingBar', () => ({ TrendingBar: () => null }));
vi.mock('../../components/PostWrapper', () => ({ PostWrapper: () => null }));
vi.mock('../../components/revs/RevTray', () => ({
  RevTray: () => <div data-testid="rev-tray" />,
}));
vi.mock('../../components/TorqBrandMark', () => ({
  TorqBrandMark: ({ lead }: { lead?: React.ReactNode }) => (
    <div data-testid="brand">{lead}</div>
  ),
}));

function renderFeed({
  active = true,
  filter = 'all',
  revs = false,
}: { active?: boolean; filter?: 'all' | 'following'; revs?: boolean } = {}) {
  const store = createTestStore([
    [revsHiddenAtom, !revs],
    [feedFilterPreferencesAtom, { 'Qalice-alice': filter }],
  ]);
  const Wrapper = jotaiWrapper(store);
  const tree = (isActive: boolean) => (
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route
              path="/"
              element={<Feed userName="alice" active={isActive} />}
            />
            <Route path="/search/creators" element={<div>Creators</div>} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </Wrapper>
  );
  const view = render(tree(active));
  return {
    ...view,
    store,
    setActive: (next: boolean) => view.rerender(tree(next)),
  };
}

async function scrollTo(top: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
  fireEvent.scroll(window);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

describe('Feed top bar', () => {
  beforeEach(() => {
    list.renders = 0;
    list.status = 'NO_RESULTS';
    follows.names = [];
  });

  afterEach(async () => {
    await scrollTo(0);
    resetScrollChrome();
  });

  it('slides the header away without rendering the posts again', async () => {
    renderFeed();
    const header = await screen.findByTestId('feed-top-panel');
    await screen.findByTestId('list-LIST_POSTS_FEED');
    expect(header).toHaveAttribute('data-hidden', 'false');
    const renders = list.renders;

    await scrollTo(200);
    await scrollTo(260);
    expect(screen.getByTestId('feed-top-panel')).toHaveAttribute(
      'data-hidden',
      'true'
    );

    await scrollTo(200);
    expect(screen.getByTestId('feed-top-panel')).toHaveAttribute(
      'data-hidden',
      'false'
    );
    expect(list.renders).toBe(renders);
  });

  it('ignores scrolling on the pages that cover it', async () => {
    const { setActive } = renderFeed();
    await screen.findByTestId('list-LIST_POSTS_FEED');
    setActive(false);
    const renders = list.renders;

    await scrollTo(200);
    await scrollTo(260);
    expect(screen.getByTestId('feed-top-panel')).toHaveAttribute(
      'data-hidden',
      'false'
    );
    expect(list.renders).toBe(renders);
  });

  it('keeps the taller Rev bar once the feed has loaded', async () => {
    renderFeed({ revs: true });
    await screen.findByTestId('list-LIST_POSTS_FEED');
    expect(screen.getByTestId('rev-tray')).toBeInTheDocument();
    expect(
      screen.getByTestId('feed-top-panel').firstElementChild
    ).toHaveAttribute('data-revs');
  });
});

describe('Feed empty states', () => {
  beforeEach(() => {
    list.renders = 0;
    list.status = 'NO_RESULTS';
    follows.names = [];
  });

  it('offers people to follow on an empty Following tab', async () => {
    renderFeed({ filter: 'following' });
    expect(
      await screen.findByText("You're not following anyone yet")
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Find people to follow' })
    );
    expect(await screen.findByText('Creators')).toBeInTheDocument();
  });

  it('keeps the usual message once you follow someone', async () => {
    follows.names = ['bob'];
    renderFeed({ filter: 'following' });
    expect(await screen.findByText('No posts yet')).toBeInTheDocument();
    expect(screen.queryByText('Find people to follow')).toBeNull();
  });

  it('drops the prompt after a follow made on another page', async () => {
    const { store } = renderFeed({ filter: 'following' });
    expect(
      await screen.findByText("You're not following anyone yet")
    ).toBeInTheDocument();

    // Following saves the name, then refreshes the app-wide follow list.
    follows.names = ['bob'];
    act(() => {
      store.set(followedUsersAtom, [
        { userName: 'bob', followIdentifier: 'follow-bob', timestamp: 1 },
      ]);
    });

    expect(await screen.findByText('No posts yet')).toBeInTheDocument();
    expect(screen.queryByText('Find people to follow')).toBeNull();
  });

  it('leaves the Everything tab as it was', async () => {
    renderFeed();
    expect(await screen.findByText('No posts yet')).toBeInTheDocument();
    expect(screen.queryByText('Find people to follow')).toBeNull();
  });
});
