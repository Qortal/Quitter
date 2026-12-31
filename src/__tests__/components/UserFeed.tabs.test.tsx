import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { createStore, Provider } from 'jotai';
import { checkGroupHasSubscription } from 'qapp-core';
import { UserFeed } from '../../components/UserFeed';
import {
  REVS_HIDDEN_STORAGE_KEY,
  revsHiddenAtom,
  subscriptionsEnabledAtom,
} from '../../state/global/settings';
import { resetGroupMetadataCache } from '../../utils/groupMetadata';
import { resetProfileSubscriptionCache } from '../../utils/profileSubscriptions';
import { ENTITY_REPLY } from '../../constants/qdn';

const { nameCheck, identifierOps } = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let checking = false;
  return {
    // Whether the name check is still running, changeable mid-test.
    nameCheck: {
      get: () => checking,
      set(next: boolean) {
        checking = next;
        listeners.forEach((listener) => listener());
      },
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    identifierOps: {
      current: null as {
        hashString: () => Promise<string>;
        buildSearchPrefix?: () => Promise<string>;
      } | null,
    },
  };
});

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: null,
    identifierOperations: identifierOps.current,
    lists: { deleteList: vi.fn() },
  }),
  useBlockedNames: () => ({
    addToBlockedList: vi.fn(),
    removeFromBlockedList: vi.fn(),
  }),
  ResourceListDisplay: () => null,
  usePublish: () => ({
    updatePublish: vi.fn(),
    publishMultipleResources: vi.fn(),
  }),
  useQortBalance: () => ({ value: null, getBalance: async () => null }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  objectToBase64: vi.fn(),
  EnumCollisionStrength: { HIGH: 14 },
  useListReturn: () => null,
  checkGroupHasSubscription: vi.fn(async () => ({ exists: false })),
  useCheckSubscriptionStatus: () => ({
    status: 'no-subscription',
    isSubscribed: false,
    needsPayment: false,
    isOwner: false,
    isMember: false,
    hasPaymentRecord: false,
    hasSubscriptionEnabled: false,
    loading: false,
    error: null,
    refresh: () => {},
  }),
}));

vi.mock('../../hooks/useNameExists', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useNameExists: () => ({
      nameExists: true,
      isChecking: useSyncExternalStore(nameCheck.subscribe, nameCheck.get),
      error: null,
      nameData: null,
    }),
  };
});

vi.mock('../../hooks/useBlockedNames', () => ({
  useBlockedNames: () => ({
    blockedNames: new Set<string>(),
    isLoading: false,
    error: null,
    hasFetched: true,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../hooks/useIsFollowing', () => ({
  useIsFollowing: () => ({ isFollowing: false, isLoading: false }),
}));

vi.mock('../../hooks/useFollowerCount', () => ({
  useFollowerCount: () => 2,
}));

vi.mock('../../hooks/useFollowingList', () => ({
  useFollowingList: () => ({
    followingCount: 3,
    followHashIdentifier: null,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../hooks/useFetchProfile', () => ({
  useFetchProfile: () => ({
    profile: null,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../hooks/usePinnedPost', () => ({
  usePinnedPost: () => ({ pin: null, post: null, isLoading: false }),
}));

vi.mock('../../hooks/useLikedPosts', () => ({
  useLikedPosts: () => ({ posts: [], isLoading: false, error: null }),
}));

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: () => null,
}));

vi.mock('../../components/EditProfileModal', () => ({
  EditProfileModal: () => null,
}));

vi.mock('../../components/FollowersList', () => ({
  FollowersList: () => null,
}));

vi.mock('../../components/UserFollowingList', () => ({
  UserFollowingList: () => null,
}));

// The Rev calendar at the top of Posts keeps sideways swipes for its months.
vi.mock('../../components/revs/ProfileRevs', () => ({
  ProfileRevs: () => (
    <div data-testid="profile-revs-stub">
      <div data-testid="rev-calendar-stub" data-no-tab-swipe="">
        Calendar
      </div>
    </div>
  ),
}));

function renderProfile(path: string, userName = 'alice') {
  const store = createStore();
  return renderProfileWith(path, userName, store);
}

function renderProfileWith(
  path: string,
  userName: string,
  store: ReturnType<typeof createStore>
) {
  const router = createMemoryRouter(
    [{ path: '*', element: <UserFeed userName={userName} /> }],
    { initialEntries: [path] }
  );
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <RouterProvider router={router} />
      </ThemeProvider>
    </Provider>
  );
  return router;
}

function panel() {
  const node = screen.getByTestId('profile-tab-panel');
  // jsdom lays nothing out: give the content a phone's width.
  Object.defineProperty(node, 'clientWidth', {
    value: 390,
    configurable: true,
  });
  return node;
}

function swipe(target: Element, from: number, to: number) {
  const init = { pointerId: 1, pointerType: 'touch', isPrimary: true };
  fireEvent.pointerDown(target, { ...init, clientX: from, clientY: 300 });
  fireEvent.pointerMove(target, {
    ...init,
    clientX: (from + to) / 2,
    clientY: 302,
  });
  fireEvent.pointerMove(target, { ...init, clientX: to, clientY: 304 });
  fireEvent.pointerUp(target, { ...init, clientX: to, clientY: 304 });
}

/** Gives the tab strip a phone-sized layout: 6 tabs of 90px in 390px. */
function layOutStrip() {
  const restore: Array<() => void> = [];
  const stub = (
    name: 'offsetWidth' | 'offsetLeft' | 'clientWidth' | 'scrollWidth',
    get: (element: HTMLElement) => number | undefined
  ) => {
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    const original =
      own ?? Object.getOwnPropertyDescriptor(Element.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return get(this) ?? original?.get?.call(this) ?? 0;
      },
    });
    restore.push(() => {
      if (own) Object.defineProperty(HTMLElement.prototype, name, own);
      else Reflect.deleteProperty(HTMLElement.prototype, name);
    });
  };
  const tabIndex = (element: HTMLElement) =>
    Array.from(element.parentElement?.children ?? []).indexOf(element);
  stub('offsetWidth', (element) =>
    element.getAttribute('role') === 'tab'
      ? 90
      : element.hasAttribute('data-tab-label')
        ? 60
        : undefined
  );
  stub('offsetLeft', (element) =>
    element.getAttribute('role') === 'tab'
      ? 6 + tabIndex(element) * 90
      : undefined
  );
  stub('clientWidth', (element) =>
    element.getAttribute('role') === 'tablist' ? 390 : undefined
  );
  stub('scrollWidth', (element) =>
    element.getAttribute('role') === 'tablist' ? 552 : undefined
  );
  const scrollTo = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    value: scrollTo,
  });
  restore.push(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });
  return { scrollTo, restore: () => restore.forEach((undo) => undo()) };
}

afterEach(() => {
  nameCheck.set(false);
  identifierOps.current = null;
  vi.mocked(checkGroupHasSubscription).mockReset();
  vi.mocked(checkGroupHasSubscription).mockImplementation(async () => ({
    exists: false,
  }));
  resetGroupMetadataCache();
  resetProfileSubscriptionCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.removeItem('torq-subscriptions-enabled');
  localStorage.removeItem(REVS_HIDDEN_STORAGE_KEY);
  document.getElementById('root')?.remove();
});

describe('UserFeed tabs', () => {
  it('is a tab list with one selected tab and its panel', () => {
    renderProfile('/user/alice');
    const list = screen.getByRole('tablist', { name: 'Profile sections' });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Posts',
      'Replies',
      'Likes',
      'Followers',
      'Following',
    ]);
    expect(list).toContainElement(tabs[0]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('tabindex', '0');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[1]).toHaveAttribute('tabindex', '-1');
    const tabPanel = screen.getByRole('tabpanel');
    expect(tabPanel).toHaveAttribute('aria-labelledby', tabs[0].id);
    expect(tabs[0]).toHaveAttribute('aria-controls', tabPanel.id);
  });

  it('keeps the profile of someone named likes on Posts', () => {
    renderProfile('/user/likes', 'likes');
    expect(screen.getByTestId('profile-tab-posts')).toHaveAttribute(
      'data-active',
      'true'
    );
    expect(screen.getByTestId('profile-tab-likes')).not.toHaveAttribute(
      'data-active'
    );
  });

  it('opens the next tab with a swipe to the left, in place of this one', async () => {
    const router = renderProfile('/user/alice');
    swipe(panel(), 300, 140);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/user/alice/replies')
    );
    expect(router.state.historyAction).toBe('REPLACE');
    // The router moves on before React has drawn the new tab.
    await waitFor(() =>
      expect(screen.getByTestId('profile-tab-replies')).toHaveAttribute(
        'aria-selected',
        'true'
      )
    );
    // The new tab comes in from the right.
    expect(panel().firstElementChild).toHaveAttribute('data-enter', 'next');
    expect(panel().style.transform).toBe('');
    expect(panel().style.opacity).toBe('');
  });

  it('stays on the first tab when swiped the other way', async () => {
    const router = renderProfile('/user/alice');
    swipe(panel(), 140, 300);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(router.state.location.pathname).toBe('/user/alice');
  });

  it('goes back a tab with a swipe to the right, coming in from the left', async () => {
    const router = renderProfile('/user/alice/likes');
    swipe(panel(), 140, 300);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/user/alice/replies')
    );
    await waitFor(() =>
      expect(panel().firstElementChild).toHaveAttribute('data-enter', 'prev')
    );
  });

  it('moves two tabs for two quick swipes', async () => {
    const router = renderProfile('/user/alice');
    swipe(panel(), 300, 140);
    swipe(panel(), 300, 140);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/user/alice/likes')
    );
  });

  it('leaves sideways swipes on the Rev calendar to its months', async () => {
    const router = renderProfile('/user/alice');
    const calendar = await screen.findByTestId('rev-calendar-stub');
    panel();
    swipe(calendar, 300, 140);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(router.state.location.pathname).toBe('/user/alice');

    // The rest of Posts, its Revs too, still swipes.
    swipe(screen.getByTestId('profile-revs-stub'), 300, 140);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/user/alice/replies')
    );
  });

  it('plays the same slide when a tab is tapped', () => {
    renderProfile('/user/alice/likes');
    fireEvent.click(screen.getByTestId('profile-tab-replies'));
    expect(panel().firstElementChild).toHaveAttribute('data-enter', 'prev');
    fireEvent.click(screen.getByTestId('profile-tab-following'));
    expect(panel().firstElementChild).toHaveAttribute('data-enter', 'next');
  });

  it('moves between tabs with the arrow keys, Home and End', () => {
    const router = renderProfile('/user/alice');
    const list = screen.getByRole('tablist');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(router.state.location.pathname).toBe('/user/alice/replies');
    expect(document.activeElement).toBe(
      screen.getByTestId('profile-tab-replies')
    );
    fireEvent.keyDown(list, { key: 'End' });
    expect(router.state.location.pathname).toBe('/user/alice/following');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(router.state.location.pathname).toBe('/user/alice/following');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(router.state.location.pathname).toBe('/user/alice');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('puts the Revs at the top of Posts, and opens Posts at the old Revs address', async () => {
    renderProfile('/user/alice/revs');
    expect(screen.getByTestId('profile-tab-posts')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.queryByTestId('profile-tab-revs')).toBeNull();
    const revs = await screen.findByTestId('profile-revs-stub');
    expect(screen.getByRole('tabpanel').firstElementChild).toContainElement(
      revs
    );
  });

  it('leaves the Revs out of Posts while Revs are off', async () => {
    const store = createStore();
    store.set(revsHiddenAtom, true);
    renderProfileWith('/user/alice', 'alice', store);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('profile-revs-stub')).toBeNull();
  });

  it('swipes from Posts to Sub Posts when the profile has a subscription', async () => {
    localStorage.setItem('torq-subscriptions-enabled', 'true');
    identifierOps.current = {
      hashString: async () => 'hash',
      buildSearchPrefix: async () => 'prefix',
    };
    vi.mocked(checkGroupHasSubscription).mockImplementation(
      async (groupId: number) =>
        groupId === 7
          ? { exists: true, groupId: 7, title: 'Mansion' }
          : { exists: false }
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/names/alice') {
          return {
            ok: true,
            json: async () => ({ name: 'alice', owner: 'Qalice' }),
          };
        }
        if (url === '/names/primary/Qalice') {
          return { ok: true, json: async () => ({ name: 'alice' }) };
        }
        if (url === '/groups/owner/Qalice') {
          return {
            ok: true,
            json: async () => [
              { groupId: 7, groupName: 'Mansion', isOpen: false },
            ],
          };
        }
        if (url === '/groups/7') {
          return {
            ok: true,
            json: async () => ({
              groupId: 7,
              groupName: 'Mansion',
              owner: 'Qalice',
              isOpen: false,
              memberCount: 2,
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );
    const store = createStore();
    store.set(subscriptionsEnabledAtom, true);
    const router = renderProfileWith('/user/alice', 'alice', store);
    await screen.findByTestId('profile-tab-sub-posts');
    swipe(panel(), 300, 140);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/user/alice/group-posts')
    );
  });
});

describe('UserFeed tab strip', () => {
  it('centres the open tab once the tabs appear after the name check', () => {
    const strip = layOutStrip();
    try {
      nameCheck.set(true);
      renderProfile('/user/alice/likes');
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();

      act(() => nameCheck.set(false));
      const list = screen.getByRole('tablist');
      expect(list).toHaveAttribute('data-mode', 'scroll');
      // Likes is the third tab: 6 + 2 × 90 = 186 from the left, 90 wide.
      expect(strip.scrollTo).toHaveBeenLastCalledWith({
        left: 186 + 45 - 195,
        behavior: 'auto',
      });
      const indicator = screen.getByTestId('profile-tab-indicator');
      expect(indicator.style.transform).toBe('translateX(186px)');
      expect(indicator.style.width).toBe('90px');
      expect(list).toHaveAttribute('data-fade-end');

      // Later changes glide, as far as the strip goes.
      fireEvent.click(screen.getByTestId('profile-tab-following'));
      expect(strip.scrollTo).toHaveBeenLastCalledWith({
        left: 552 - 390,
        behavior: 'smooth',
      });
      expect(indicator.style.transform).toBe('translateX(366px)');
    } finally {
      strip.restore();
    }
  });

  it('starts a new tab at its first item when the page was scrolled past the tabs', () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    renderProfile('/user/alice');
    const info = screen.getByRole('tablist').parentElement
      ?.previousElementSibling as HTMLElement;
    // The tabs would sit 500px down the page; the reader is at 900.
    root.scrollTop = 900;
    vi.spyOn(info, 'getBoundingClientRect').mockReturnValue({
      bottom: -400,
    } as DOMRect);
    fireEvent.click(screen.getByTestId('profile-tab-replies'));
    expect(root.scrollTop).toBe(500);
  });

  it('leaves the page where it is when the tabs are still below', () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    renderProfile('/user/alice');
    const info = screen.getByRole('tablist').parentElement
      ?.previousElementSibling as HTMLElement;
    root.scrollTop = 100;
    vi.spyOn(info, 'getBoundingClientRect').mockReturnValue({
      bottom: 400,
    } as DOMRect);
    fireEvent.click(screen.getByTestId('profile-tab-replies'));
    expect(root.scrollTop).toBe(100);
  });
});

describe('UserFeed Replies tab', () => {
  it('offers Retry when the reply search cannot be built', async () => {
    let failReplies = true;
    const buildSearchPrefix = vi.fn(async (...args: unknown[]) => {
      if (args[0] === ENTITY_REPLY && failReplies) {
        throw new Error('hash failed');
      }
      return 'prefix';
    });
    identifierOps.current = {
      hashString: async () => 'hash',
      buildSearchPrefix,
    };
    renderProfile('/user/alice/replies');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load replies");
    // Not "No replies yet": Torq doesn't know.
    expect(screen.queryByText('No replies yet')).toBeNull();

    failReplies = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(
      buildSearchPrefix.mock.calls.filter(([entity]) => entity === ENTITY_REPLY)
    ).toHaveLength(2);
  });
});

describe('UserFeed one-row bar', () => {
  /** The tabs' bar, the profile above it, what joins it, and the page. */
  function parts() {
    const bar = screen.getByRole('tablist').parentElement as HTMLElement;
    return {
      bar,
      info: bar.previousElementSibling as HTMLElement,
      lead: screen.getByTestId('profile-tabs-lead'),
      page: bar.parentElement as HTMLElement,
    };
  }

  /** jsdom lays nothing out: the profile says where its bottom is. */
  function scrollProfileTo(info: HTMLElement, bottom: number) {
    vi.spyOn(info, 'getBoundingClientRect').mockReturnValue({
      height: 300,
      bottom,
    } as DOMRect);
    fireEvent.scroll(window);
  }

  it('folds the header into the tabs once the profile is scrolled by', async () => {
    renderProfile('/user/alice');
    const { info, lead, page } = parts();
    const header = page.firstElementChild as HTMLElement;
    // At the top the header shows, and nothing sits beside the tabs.
    expect(page).not.toHaveAttribute('data-compact');
    expect(lead).toHaveAttribute('aria-hidden', 'true');
    expect(lead).toHaveAttribute('inert');
    expect(header).not.toHaveAttribute('inert');

    scrollProfileTo(info, -20);
    await waitFor(() => expect(page).toHaveAttribute('data-compact'));
    expect(lead).not.toHaveAttribute('aria-hidden');
    expect(lead).not.toHaveAttribute('inert');
    expect(
      within(lead).getByRole('button', { name: 'Back' })
    ).toBeInTheDocument();
    expect(
      within(lead).getByRole('button', { name: 'alice, back to the top' })
    ).toBeInTheDocument();
    // The header it stands in for is out of reach while it's away.
    expect(header).toHaveAttribute('inert');

    scrollProfileTo(info, 240);
    await waitFor(() => expect(page).not.toHaveAttribute('data-compact'));
    expect(lead).toHaveAttribute('aria-hidden', 'true');
    expect(header).not.toHaveAttribute('inert');
  });

  it('leaves Back to the floating button on a phone', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width: 1000px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as typeof window.matchMedia;
    try {
      renderProfile('/user/alice');
      const { info, lead, page } = parts();

      scrollProfileTo(info, -20);
      await waitFor(() => expect(page).toHaveAttribute('data-compact'));
      expect(within(lead).queryByRole('button', { name: 'Back' })).toBeNull();
      expect(
        within(lead).getByRole('button', { name: 'alice, back to the top' })
      ).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });
});
