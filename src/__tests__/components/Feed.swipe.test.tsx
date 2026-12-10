import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { resetPostNavigationSuppress } from '../../utils/textSelection';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { LoaderListStatus } from 'qapp-core';
import { Feed } from '../../components/Feed';
import { followedUsersAtom } from '../../state/global/follows';
import {
  feedFilterPreferencesAtom,
  groupPostTimesAtom,
} from '../../state/global/profile';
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

const TOUCH = { pointerId: 1, pointerType: 'touch', isPrimary: true };

/** A finger across `target` from `from` to `to`, let go there. */
function swipe(target: Element, from: number, to: number) {
  fireEvent.pointerDown(target, { ...TOUCH, clientX: from, clientY: 300 });
  fireEvent.pointerMove(target, {
    ...TOUCH,
    clientX: (from + to) / 2,
    clientY: 300,
  });
  fireEvent.pointerMove(target, { ...TOUCH, clientX: to, clientY: 300 });
  fireEvent.pointerUp(target, { ...TOUCH, clientX: to, clientY: 300 });
}

/** Lets the posts slide out before the other feed opens. */
async function slideOut() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
}

describe('Feed swipes', () => {
  beforeEach(() => {
    list.renders = 0;
    list.status = 'NO_RESULTS';
    follows.names = ['bob'];
  });

  afterEach(() => {
    resetPostNavigationSuppress();
  });

  it('opens Following with a swipe to the left, and Everything with one to the right', async () => {
    const { store } = renderFeed();
    await screen.findByTestId('list-LIST_POSTS_FEED');
    const posts = screen.getByTestId('feed-posts');

    swipe(posts, 700, 300);
    await slideOut();
    expect(
      await screen.findByTestId('list-LIST_POSTS_FEED_FOLLOWING_SUB')
    ).toBeInTheDocument();
    expect(store.get(feedFilterPreferencesAtom)).toEqual({
      'Qalice-alice': 'following',
    });
    expect(
      screen.getByRole('button', { name: 'following and subscriptions' })
    ).toHaveAttribute('aria-pressed', 'true');

    swipe(posts, 300, 700);
    await slideOut();
    expect(
      await screen.findByTestId('list-LIST_POSTS_FEED')
    ).toBeInTheDocument();
    expect(store.get(feedFilterPreferencesAtom)).toEqual({
      'Qalice-alice': 'all',
    });
  });

  it('gives only a little past Everything, where there is no feed', async () => {
    renderFeed();
    await screen.findByTestId('list-LIST_POSTS_FEED');
    const posts = screen.getByTestId('feed-posts');
    fireEvent.pointerDown(posts, { ...TOUCH, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(posts, { ...TOUCH, clientX: 400, clientY: 300 });
    fireEvent.pointerMove(posts, { ...TOUCH, clientX: 700, clientY: 300 });
    const shift = Number(
      posts.style.transform.match(/translate3d\((-?[\d.]+)px/)?.[1]
    );
    expect(shift).toBeGreaterThan(0);
    expect(shift).toBeLessThanOrEqual(28);
    fireEvent.pointerUp(posts, { ...TOUCH, clientX: 700, clientY: 300 });
    await slideOut();
    expect(screen.getByTestId('list-LIST_POSTS_FEED')).toBeInTheDocument();
  });
});
