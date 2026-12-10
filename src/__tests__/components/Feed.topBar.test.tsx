import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { LoaderListStatus } from 'qapp-core';
import { Feed } from '../../components/Feed';
import { followedUsersAtom } from '../../state/global/follows';
import {
  feedFilterPreferencesAtom,
  groupPostTimesAtom,
} from '../../state/global/profile';
import {
  homeTopBarAtom,
  revTopBarAtom,
  revsHiddenAtom,
  trendingEnabledAtom,
} from '../../state/global/settings';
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
    list: {
      renders: 0,
      status: 'NO_RESULTS' as string,
      onNewData: null as
        | null
        | ((hasNewData: boolean, rows: Array<Record<string, string>>) => void),
    },
    follows: { names: [] as string[] },
  };
});
const composer = vi.hoisted(() => ({
  props: null as { hideAvatar?: boolean; newRevPlus?: boolean } | null,
}));

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14 },
  useGlobal: () => globalState,
  ResourceListDisplay: ({
    listName,
    loaderList,
    onNewData,
  }: {
    listName: string;
    loaderList: (status: LoaderListStatus) => React.ReactNode;
    onNewData?: typeof list.onNewData;
  }) => {
    list.renders += 1;
    list.onNewData = onNewData ?? null;
    return (
      <div data-testid={`list-${listName}`}>
        {loaderList(list.status as LoaderListStatus)}
      </div>
    );
  },
}));

// New posts are ready at once, and the feed has been scrolled past them.
vi.mock('../../utils/readyNewPosts', () => ({
  fetchReadyNewPosts: async (rows: unknown[]) =>
    rows.map((row) => ({ qortalMetadata: row, data: {} })),
}));
vi.mock('../../utils/newestPostInView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/newestPostInView')>()),
  homeFeedNewestPostInView: () => false,
}));

vi.mock('../../hooks/useFollowingListDB', () => {
  const fetchNames = async () => follows.names;
  return { useFollowedNamesDB: () => fetchNames };
});

vi.mock('../../components/NewPostInput', () => ({
  NewPostInput: (props: { hideAvatar?: boolean; newRevPlus?: boolean }) => {
    composer.props = props;
    return null;
  },
}));
const trends = vi.hoisted(() => ({ broken: false }));
vi.mock('../../components/TrendingBar', () => ({
  TrendingBar: () => {
    if (trends.broken) throw new Error('trends broke');
    return <div data-testid="trends" />;
  },
}));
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
  heads = true,
  bar = true,
  trending = false,
}: {
  active?: boolean;
  filter?: 'all' | 'following';
  revs?: boolean;
  heads?: boolean;
  bar?: boolean;
  trending?: boolean;
} = {}) {
  const store = createTestStore([
    [revsHiddenAtom, !revs],
    [revTopBarAtom, heads],
    [homeTopBarAtom, bar],
    [trendingEnabledAtom, trending],
    [feedFilterPreferencesAtom, { 'Qalice-alice': filter }],
    // The app's group loader has run: no group has posts.
    [groupPostTimesAtom, {}],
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
    // The row has your avatar and its +; the composer shows neither.
    expect(composer.props).toMatchObject({
      hideAvatar: true,
      newRevPlus: false,
    });
  });

  it('brings back the logo when the Rev heads are off in Settings', async () => {
    renderFeed({ revs: true, heads: false });
    await screen.findByTestId('list-LIST_POSTS_FEED');
    expect(screen.queryByTestId('rev-tray')).toBeNull();
    expect(screen.getByTestId('brand')).toBeInTheDocument();
    expect(
      screen.getByTestId('feed-top-panel').firstElementChild
    ).not.toHaveAttribute('data-revs');
    // The + for a new Rev moves to your avatar by the composer.
    expect(composer.props).toMatchObject({
      hideAvatar: false,
      newRevPlus: true,
    });
  });

  it('keeps the post box and the feed when the trends bar breaks', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    trends.broken = true;
    composer.props = null;
    renderFeed({ trending: true });
    expect(await screen.findByTestId('feed-posts')).toBeInTheDocument();
    await waitFor(() => expect(composer.props).not.toBeNull());
    expect(screen.queryByTestId('trends')).toBeNull();
    trends.broken = false;
    vi.mocked(console.error).mockRestore();
  });

  it('shows the trends bar when trends are on', async () => {
    renderFeed({ trending: true });
    expect(await screen.findByTestId('trends')).toBeInTheDocument();
  });

  it('starts Home with the composer when the top bar is off in Settings', async () => {
    renderFeed({ revs: true, heads: false, bar: false });
    await screen.findByTestId('list-LIST_POSTS_FEED');
    expect(screen.queryByTestId('brand')).toBeNull();
    expect(screen.getByTestId('feed-top-panel')).toHaveAttribute('data-bare');
    expect(composer.props).toMatchObject({ newRevPlus: true });
  });

  it('still shows new posts at the top with no bar', async () => {
    renderFeed({ bar: false });
    await screen.findByTestId('list-LIST_POSTS_FEED');
    await act(async () => {
      list.onNewData?.(true, [
        { name: 'bob', identifier: 'post-1', service: 'DOCUMENT' },
      ]);
    });
    const pill = await screen.findByTestId('new-posts-notice');
    expect(screen.getByTestId('feed-top-panel')).toHaveAttribute('data-bare');
    expect(screen.getByTestId('feed-top-panel')).toContainElement(pill);
  });

  it('keeps the bar for the Rev heads, whatever the top bar setting', async () => {
    renderFeed({ revs: true, bar: false });
    await screen.findByTestId('list-LIST_POSTS_FEED');
    expect(screen.getByTestId('rev-tray')).toBeInTheDocument();
    expect(screen.getByTestId('feed-top-panel')).not.toHaveAttribute(
      'data-bare'
    );
  });

  it('offers no + for a new Rev while Revs are off', async () => {
    renderFeed({ revs: false, heads: false });
    await screen.findByTestId('list-LIST_POSTS_FEED');
    expect(composer.props).toMatchObject({
      hideAvatar: false,
      newRevPlus: false,
    });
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
