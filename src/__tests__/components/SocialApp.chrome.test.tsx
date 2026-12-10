import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect, type ReactNode } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';

const app = vi.hoisted(() => ({
  lists: { deleteResource: () => {}, deleteList: () => {} },
  composerError: null as Error | null,
  /** The props the feed got, render by render. */
  feedProps: [] as Record<string, unknown>[],
}));

vi.mock('qapp-core', () => ({
  GlobalProvider: ({ children }: { children: ReactNode }) => children,
  useGlobal: () => ({
    auth: { name: 'alice', address: 'ADDR' },
    identifierOperations: {},
    lists: app.lists,
  }),
  usePublish: () => ({ publishMultipleResources: vi.fn() }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showLoading: vi.fn(),
  dismissToast: vi.fn(),
}));

// The app around the pages: AppWrapper's own page placement stays real.
vi.mock('../../styles/Layout', () => ({ default: () => <Outlet /> }));
vi.mock('../../utils/hiddenFeed', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  installHiddenPublisherListFilter: () => {},
}));
vi.mock('../../utils/qdnMemoryCache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureQortalRequestWrapped: () => {},
}));
vi.mock('../../hooks/useFollowsList', () => ({
  useFollowsList: () => ({
    followedUsers: [],
    isLoading: false,
    error: null,
    refetch: () => {},
  }),
}));
vi.mock('../../hooks/useNotifications', () => ({ useNotifications: () => {} }));
vi.mock('../../hooks/useBookmarks', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBookmarksLoader: () => {},
}));
vi.mock('../../hooks/useInitializePrivateGroups', () => ({
  useInitializePrivateGroups: () => {},
}));
vi.mock('../../hooks/useBlockedNames', () => ({
  useBlockedNames: () => ({ refetch: () => {}, hasFetched: true }),
}));
vi.mock('../../hooks/usePinnedPost', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePinnedPostRef: () => {},
}));
vi.mock('../../hooks/useComposeSeed', () => ({ useComposeSeed: () => null }));
vi.mock('../../hooks/usePhoneLayout', () => ({ usePhoneLayout: () => true }));

vi.mock('../../components/Feed', async () => {
  const { subscribeHomeFeedRefresh } = await vi.importActual<
    typeof import('../../utils/homeFeedRefresh')
  >('../../utils/homeFeedRefresh');
  return {
    Feed: (props: Record<string, unknown>) => {
      app.feedProps.push(props);
      useEffect(() => subscribeHomeFeedRefresh(() => app.lists.deleteList()));
      return <div data-testid="feed" />;
    },
  };
});
vi.mock('../../components/PostPage', () => ({
  PostPage: () => <div data-testid="post-page" />,
}));
vi.mock('../../components/NotificationsPage', () => ({
  NotificationsPage: () => <div data-testid="notifications-page" />,
}));
vi.mock('../../components/BookmarksPage', () => ({
  BookmarksPage: () => <div data-testid="bookmarks-page" />,
}));
vi.mock('../../components/UserFeed', () => ({ UserFeed: () => null }));
vi.mock('../../components/SearchPage', () => ({ SearchPage: () => null }));
vi.mock('../../components/BlockedUsersPage', () => ({
  BlockedUsersPage: () => null,
}));
vi.mock('../../components/SettingsPage', () => ({ SettingsPage: () => null }));
vi.mock('../../components/GroupsPage', () => ({ GroupsPage: () => null }));
vi.mock('../../components/Sidebar', () => ({
  Sidebar: () => null,
  RightSidebar: () => null,
}));
vi.mock('../../components/BackgroundVideos', () => ({
  BackgroundVideoHost: () => null,
  BackgroundVideoStack: () => null,
}));
vi.mock('../../components/RevLayers', () => ({ RevLayers: () => null }));
vi.mock('../../components/NotificationSnackbar', () => ({
  NotificationSnackbar: () => null,
}));
vi.mock('../../components/NameSwitcher', () => ({ NameSwitcher: () => null }));
vi.mock('../../components/NewPostModal', () => ({
  NewPostModal: () => {
    if (app.composerError) throw app.composerError;
    return <div data-testid="composer" />;
  },
}));

import { AppWrapper } from '../../AppWrapper';
import { SocialApp } from '../../components/SocialApp';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { rememberFeedScroll } from '../../utils/pageScroll';
import { resetScrollChrome } from '../../utils/scrollChrome';

const originalMatchMedia = window.matchMedia;
const originalScrollTo = window.scrollTo;

function phoneMatchMedia(query: string) {
  return {
    matches: query.includes('max-width: 1000px'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  };
}

function setScrollY(top: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
}

/** The reader scrolls; the shared header state reads it next frame. */
async function scrollPage(top: number) {
  setScrollY(top);
  fireEvent.scroll(window);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

function renderApp(entries: string[]) {
  const page = { element: <SocialApp userName="alice" /> };
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppWrapper />,
        children: [
          { index: true, ...page },
          { path: 'post/:name/:postId', ...page },
          { path: 'notifications', ...page },
          { path: 'bookmarks', ...page },
        ],
      },
    ],
    { initialEntries: entries, initialIndex: entries.length - 1 }
  );
  const Store = jotaiWrapper(createTestStore());
  render(
    <Store>
      <ThemeProvider theme={createTheme()}>
        <RouterProvider router={router} />
      </ThemeProvider>
    </Store>
  );
  return router;
}

/** Lets the scroll that is tried again after a navigation run. */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
}

function sideBarRow(name: RegExp) {
  fireEvent.click(screen.getByLabelText('Menu', { selector: 'button' }));
  return within(screen.getByRole('presentation')).getByRole('button', {
    name,
  });
}

describe('SocialApp floating chrome', () => {
  beforeEach(() => {
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    // jsdom does not scroll; keep the page offset where scrolls put it.
    window.scrollTo = vi.fn((x?: ScrollToOptions | number, y?: number) => {
      setScrollY(typeof x === 'object' ? (x.top ?? 0) : (y ?? 0));
    }) as typeof window.scrollTo;
    setScrollY(0);
    app.lists.deleteList = vi.fn();
    app.composerError = null;
    app.feedProps = [];
  });

  afterEach(async () => {
    window.matchMedia = originalMatchMedia;
    window.scrollTo = originalScrollTo;
    await scrollPage(0);
    resetScrollChrome();
    vi.restoreAllMocks();
  });

  it('keeps Notifications open when its highlighted row is tapped', async () => {
    const router = renderApp(['/bookmarks', '/notifications']);
    fireEvent.click(sideBarRow(/Notifications/));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/notifications')
    );
    expect(router.state.historyAction).toBe('REPLACE');
    // The page is a lazy part, so it can still be on its way.
    expect(await screen.findByTestId('notifications-page')).toBeInTheDocument();
    await settle();
  });

  it('leaves the page it is leaving where it is when Home is tapped', async () => {
    setScrollY(1500);
    const router = renderApp(['/bookmarks']);
    const leftPageScrolled = vi.fn();
    vi.mocked(window.scrollTo).mockImplementation(() => {
      if (screen.queryByTestId('bookmarks-page')) leftPageScrolled();
      setScrollY(0);
    });

    fireEvent.click(sideBarRow(/Home/));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await settle();
    expect(leftPageScrolled).not.toHaveBeenCalled();
    // Home itself still reloads, at its top.
    expect(app.lists.deleteList).toHaveBeenCalledTimes(1);
    expect(window.scrollY).toBe(0);
  });

  it('shows the round buttons on Home after Back from a post read far down', async () => {
    const router = renderApp(['/']);
    const menu = () => screen.getByLabelText('Menu', { selector: 'button' });
    // The feed spot the post was opened from.
    setScrollY(2300);
    rememberFeedScroll();

    await act(() => router.navigate('/post/bob/p1'));
    await scrollPage(0);
    await scrollPage(1900);
    await scrollPage(2000);
    expect(menu()).toHaveAttribute('data-parked', 'true');

    // Home goes back to the feed spot, further down than the post was read.
    await act(() => router.navigate('/'));
    expect(window.scrollY).toBe(2300);
    await scrollPage(2300);
    expect(menu()).toHaveAttribute('data-parked', 'false');
    expect(screen.getByLabelText('Create post')).toHaveStyle({
      visibility: 'visible',
    });
  });

  it('closes a composer that breaks, so the next Post opens a new one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp(['/']);
    app.composerError = new Error('boom');
    fireEvent.click(screen.getByLabelText('Create post'));
    expect(screen.queryByTestId('composer')).toBeNull();

    app.composerError = null;
    fireEvent.click(screen.getByLabelText('Create post'));
    expect(screen.getByTestId('composer')).toBeInTheDocument();
  });

  it('lets the notice for a composer from an older Torq be closed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp(['/']);
    app.composerError = new TypeError(
      'Failed to fetch dynamically imported module: /assets/Old.js'
    );
    fireEvent.click(screen.getByLabelText('Create post'));
    expect(screen.getByRole('alert')).toHaveTextContent('Torq was updated');

    fireEvent.click(screen.getByLabelText('Dismiss'));
    expect(screen.queryByRole('alert')).toBeNull();
    app.composerError = null;
    fireEvent.click(screen.getByLabelText('Create post'));
    expect(screen.getByTestId('composer')).toBeInTheDocument();
  });

  it('keeps the feed as wide as its column while it loads, and hides it on other pages', async () => {
    const router = renderApp(['/']);
    // The column centres what it holds: without a width of its own the feed
    // is only as wide as a loader, then widens when posts come in.
    const slot = screen.getByTestId('feed').parentElement as HTMLElement;
    expect(slot).toHaveStyle({ width: '100%' });
    expect(slot).toBeVisible();

    await act(() => router.navigate('/notifications'));
    expect(screen.getByTestId('feed').parentElement).not.toBeVisible();
  });

  it('hands the feed the same handlers on every page, so its cards stay put', async () => {
    const router = renderApp(['/']);
    await act(() => router.navigate('/post/bob/p1'));
    await act(() => router.navigate('/'));

    const handlers = [
      'onPostClick',
      'onEdit',
      'onDelete',
      'onPin',
      'onFollow',
      'onUnfollow',
      'onLike',
      'onRetweet',
      'onReply',
      'onShare',
      'onUserClick',
      'onHashtagClick',
    ];
    const [first] = app.feedProps;
    expect(app.feedProps.length).toBeGreaterThan(2);
    for (const props of app.feedProps) {
      for (const name of handlers) expect(props[name]).toBe(first[name]);
    }
  });

  it('still keeps the feed spot only when a post is opened from Home', async () => {
    const router = renderApp(['/']);
    const openPost = app.feedProps[0].onPostClick as (
      postId: string,
      postName: string
    ) => void;

    setScrollY(1234);
    await act(async () => openPost('p2', 'carol'));
    expect(router.state.location.pathname).toBe('/post/carol/p2');

    // Opened again from the post page: the feed spot stays where it was.
    setScrollY(50);
    await act(async () => openPost('p3', 'dave'));
    expect(router.state.location.pathname).toBe('/post/dave/p3');

    await act(() => router.navigate('/'));
    expect(window.scrollY).toBe(1234);
  });
});
