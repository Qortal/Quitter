import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import { createStore, Provider } from 'jotai';
import { checkGroupHasSubscription } from 'qapp-core';
import { UserFeed } from '../../components/UserFeed';
import { subscriptionsEnabledAtom } from '../../state/global/settings';
import { resetGroupMetadataCache } from '../../utils/groupMetadata';
import { resetProfileSubscriptionCache } from '../../utils/profileSubscriptions';

const { EMPTY_LIKES } = vi.hoisted(() => ({
  EMPTY_LIKES: [] as Array<{
    name: string;
    identifier: string;
    likedAt: number;
  }>,
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: authState.current,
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

vi.mock('../../hooks/useNameExists', () => ({
  useNameExists: () => ({
    nameExists: true,
    isChecking: false,
    error: null,
    nameData: null,
  }),
}));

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
  useIsFollowing: () => ({
    isFollowing: false,
    isLoading: false,
    failed: followCheck.failed,
    retry: followCheck.retry,
  }),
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

const followCheck = vi.hoisted(() => ({
  failed: false,
  retry: (() => {}) as () => void,
}));

const { profileState, authState, identifierOps } = vi.hoisted(() => ({
  profileState: {
    current: null as { bio?: string; groups?: number[] } | null,
  },
  authState: {
    current: null as { name?: string; address?: string } | null,
  },
  identifierOps: {
    current: null as {
      hashString: () => Promise<string>;
      buildSearchPrefix?: () => Promise<string>;
    } | null,
  },
}));

vi.mock('../../hooks/useFetchProfile', () => ({
  useFetchProfile: () => ({
    profile: profileState.current,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../hooks/usePinnedPost', () => ({
  usePinnedPost: () => ({ pin: null, post: null, isLoading: false }),
}));

vi.mock('../../hooks/useLikedPosts', () => ({
  useLikedPosts: () => ({
    posts: EMPTY_LIKES,
    isLoading: false,
    error: null,
  }),
}));

vi.mock('../../components/Post', () => ({
  Post: () => null,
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

vi.mock('../../components/revs/ProfileRevs', () => ({
  ProfileRevs: ({ userName }: { userName: string }) => (
    <div data-testid="profile-revs-stub">{userName}</div>
  ),
}));

describe('UserFeed likes tab', () => {
  it('places Likes to the right of Replies and opens that list', async () => {
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/alice']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="alice" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    const replies = screen.getByTestId('profile-tab-replies');
    const likes = screen.getByTestId('profile-tab-likes');
    const followers = screen.getByTestId('profile-tab-followers');
    expect(replies.nextElementSibling).toBe(likes);
    expect(likes.nextElementSibling).toBe(followers);

    // One row of tabs that scrolls sideways when they don't all fit.
    const strip = screen.getByTestId('profile-tabs');
    expect(strip).toHaveAttribute('role', 'tablist');
    expect(likes).toHaveAttribute('role', 'tab');
    expect(likes).toHaveAttribute('aria-selected', 'false');
    const style = window.getComputedStyle(strip);
    expect(style.flexWrap).toBe('nowrap');
    expect(style.overflowX).toBe('auto');

    fireEvent.click(likes);
    expect(likes).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('profile-likes-empty')).toBeTruthy();
    expect(screen.getByText("alice hasn't liked any posts yet.")).toBeTruthy();
  });

  it('hides Sub Posts when the profile has no subscription', () => {
    localStorage.setItem('torq-subscriptions-enabled', 'true');
    const store = createStore();
    store.set(subscriptionsEnabledAtom, true);
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/user/alice']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="alice" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    expect(screen.queryByTestId('profile-tab-sub-posts')).not.toBeInTheDocument();
    expect(screen.getByTestId('profile-tab-posts').nextElementSibling).toBe(
      screen.getByTestId('profile-tab-replies')
    );
  });

  it('shows their Revs at the top of Posts, with no Revs tab', async () => {
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/alice']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="alice" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    expect(screen.queryByTestId('profile-tab-revs')).toBeNull();
    expect(screen.getByTestId('profile-tab-posts')).toHaveAttribute(
      'data-active',
      'true'
    );
    expect(await screen.findByTestId('profile-revs-stub')).toHaveTextContent(
      'alice'
    );
  });

  it('opens Posts, with its Revs, at the old Revs address', async () => {
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/alice/revs']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="alice" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    expect(screen.getByTestId('profile-tab-posts')).toHaveAttribute(
      'data-active',
      'true'
    );
    expect(await screen.findByTestId('profile-revs-stub')).toBeInTheDocument();
  });

  it('keeps the profile of someone named revs on Posts', async () => {
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/revs']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="revs" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    expect(screen.getByTestId('profile-tab-posts')).toHaveAttribute(
      'data-active',
      'true'
    );
    // Their own Revs, at the top of their Posts.
    expect(await screen.findByTestId('profile-revs-stub')).toHaveTextContent(
      'revs'
    );
  });

  it('places Sub Posts immediately to the right of Posts when a subscription is active', async () => {
    resetGroupMetadataCache();
    localStorage.setItem('torq-subscriptions-enabled', 'true');
    identifierOps.current = {
      hashString: async () => 'hash',
      buildSearchPrefix: async () => 'prefix',
    };
    vi.mocked(checkGroupHasSubscription).mockImplementation(async (groupId: number) =>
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
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/user/alice']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="alice" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    const subPosts = await screen.findByTestId('profile-tab-sub-posts');
    const posts = screen.getByTestId('profile-tab-posts');
    const replies = screen.getByTestId('profile-tab-replies');
    expect(posts.nextElementSibling).toBe(subPosts);
    expect(subPosts.nextElementSibling).toBe(replies);
  });

  it('places the bio across the profile, under the action buttons', () => {
    profileState.current = {
      bio: 'Life long learning child like curious scientist, traveler and guide.\nqortal://WEBSITE/Simon%20James',
    };
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/alice']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="alice" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    const bio = screen.getByTestId('profile-bio');
    const followRow = screen.getByTestId('profile-follow-row');
    const link = bio.querySelector('[data-torq-bio-link]');
    // The website shows as its own card, keeping the link to open.
    expect(link).toHaveAttribute('title', 'qortal://WEBSITE/Simon%20James');
    expect(link?.textContent).toContain('Simon James');
    expect(followRow.contains(bio)).toBe(false);
    expect(bio.parentElement?.contains(followRow)).toBe(true);
    expect(window.getComputedStyle(link as Element).wordBreak).not.toBe(
      'break-all'
    );
    profileState.current = null;
  });

  it('puts the edit icon at the bottom right of the authenticated profile', () => {
    authState.current = { name: 'Simon James', address: 'Qsimon' };
    profileState.current = {
      bio: 'Life long learning child like curious scientist, traveler and guide.',
    };
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/Simon%20James']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="Simon James" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );
    const edit = screen.getByTestId('profile-edit-bio');
    const actions = screen.getByTestId('profile-own-actions');
    const bio = screen.getByTestId('profile-bio');
    expect(actions.contains(edit)).toBe(true);
    expect(actions.contains(bio)).toBe(false);
    expect(actions.lastElementChild).toBe(edit);
    expect(bio.parentElement?.parentElement?.contains(actions)).toBe(true);
    const style = window.getComputedStyle(actions);
    expect(style.flexDirection).toBe('column');
    expect(style.justifyContent).toBe('space-between');
    expect(style.alignItems).toBe('flex-end');
    expect(screen.queryByTestId('profile-follow-row')).not.toBeInTheDocument();
  });

  /** Simon James is the primary name on Qsimon, Simon Alt a second name on it. */
  function stubSimonAccount() {
    resetGroupMetadataCache();
    identifierOps.current = {
      hashString: async () => 'hash',
      buildSearchPrefix: async () => 'prefix',
    };
    vi.mocked(checkGroupHasSubscription).mockImplementation(async (groupId: number) =>
      groupId === 7
        ? { exists: true, groupId: 7, title: 'Mansion' }
        : { exists: false }
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/names/Simon%20James') {
          return {
            ok: true,
            json: async () => ({ name: 'Simon James', owner: 'Qsimon' }),
          };
        }
        if (url === '/names/Simon%20Alt') {
          return {
            ok: true,
            json: async () => ({ name: 'Simon Alt', owner: 'Qsimon' }),
          };
        }
        if (url === '/names/primary/Qsimon') {
          return { ok: true, json: async () => ({ name: 'Simon James' }) };
        }
        if (url === '/groups/owner/Qsimon') {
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
              owner: 'Qsimon',
              ownerPrimaryName: 'Simon James',
              isOpen: false,
              memberCount: 6,
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );
  }

  it('shows subscribers next to followers when a subscription is active', async () => {
    stubSimonAccount();
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/Simon%20James']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="Simon James" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );

    const subscribers = await screen.findByTestId('profile-subscriber-count');
    expect(subscribers).toHaveTextContent('5 Subscribers');
    expect(subscribers.parentElement?.textContent).toMatch(
      /Followers\s*·\s*5 Subscribers/
    );
  });

  it("leaves the primary name's subscribers off a second name on the account", async () => {
    stubSimonAccount();
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/Simon%20Alt']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="Simon Alt" />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/groups/owner/Qsimon')
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(checkGroupHasSubscription).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId('profile-subscriber-count')
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('profile-subscribe-7')).not.toBeInTheDocument();
  });
});

afterEach(() => {
  profileState.current = null;
  authState.current = null;
  identifierOps.current = null;
  followCheck.failed = false;
  followCheck.retry = () => {};
  vi.mocked(checkGroupHasSubscription).mockReset();
  vi.mocked(checkGroupHasSubscription).mockImplementation(async () => ({
    exists: false,
  }));
  resetGroupMetadataCache();
  resetProfileSubscriptionCache();
  vi.unstubAllGlobals();
  localStorage.removeItem('torq-subscriptions-enabled');
});

/** Every rule styling this element, each with the media query it sits in. */
function rulesFor(element: Element): string[] {
  const classes = [...element.classList].filter((name) =>
    name.startsWith('css-')
  );
  const found: string[] = [];
  const visit = (rules: CSSRuleList, media: string) => {
    for (const rule of [...rules]) {
      if ('media' in rule && 'cssRules' in rule) {
        visit(
          (rule as CSSMediaRule).cssRules,
          (rule as CSSMediaRule).media.mediaText
        );
      } else if (
        'selectorText' in rule &&
        classes.some((name) =>
          (rule as CSSStyleRule).selectorText.includes(name)
        )
      ) {
        found.push(`${media} | ${rule.cssText}`);
      }
    }
  };
  for (const sheet of [...document.styleSheets]) {
    try {
      visit(sheet.cssRules, '');
    } catch {
      // A sheet from elsewhere cannot be read.
    }
  }
  return found;
}

const MOUSE_ONLY = '(hover: hover) and (pointer: fine)';

function renderProfileOf(userName: string) {
  render(
    <Provider>
      <MemoryRouter initialEntries={[`/user/${encodeURIComponent(userName)}`]}>
        <ThemeProvider theme={createTheme()}>
          <UserFeed userName={userName} />
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );
}

describe('UserFeed buttons on a touch screen', () => {
  it('grows Back, Follow, and Block on hover for a mouse only', () => {
    authState.current = { name: 'bob', address: 'Qbob' };
    renderProfileOf('alice');
    const buttons = [
      // The header's Back; the one-row bar's is the same button.
      screen.getAllByTestId('ArrowBackIcon')[0].closest('button') as Element,
      screen.getByRole('button', { name: 'Follow' }),
      screen.getByRole('button', { name: 'Block' }),
    ];

    for (const button of buttons) {
      const hover = rulesFor(button).filter((rule) => rule.includes(':hover'));
      const grows = hover.filter((rule) => rule.includes('scale('));
      expect(grows.length, button.textContent ?? '').toBeGreaterThan(0);
      for (const rule of grows) {
        expect(rule.startsWith(`${MOUSE_ONLY} |`), rule).toBe(true);
      }
      // A tap leaves :hover behind on Android, so no tint outside it either.
      for (const rule of hover.filter((rule) => !rule.startsWith(MOUSE_ONLY))) {
        expect(rule).not.toMatch(/rgba\((29, 155, 240|211, 47, 47)/);
      }
    }
  });

  it('gives the Edit button a fingertip-sized target without changing its look', () => {
    authState.current = { name: 'alice', address: 'Qalice' };
    renderProfileOf('alice');

    expect(rulesFor(screen.getByTestId('profile-edit-bio'))).toContainEqual(
      expect.stringMatching(
        /^\(pointer: coarse\) \| .*::after \{.*content: "";.*position: absolute;.*inset: -7px;/
      )
    );
  });
});

describe('UserFeed follow check', () => {
  it('offers Retry, not Follow, when it could not tell whether you follow them', () => {
    authState.current = { name: 'bob', address: 'Qbob' };
    followCheck.failed = true;
    followCheck.retry = vi.fn();
    const onFollow = vi.fn();
    render(
      <Provider>
        <MemoryRouter initialEntries={['/user/alice']}>
          <ThemeProvider theme={createTheme()}>
            <UserFeed userName="alice" onFollow={onFollow} />
          </ThemeProvider>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry).toHaveAttribute(
      'title',
      "Couldn't check whether you follow alice"
    );
    fireEvent.click(retry);
    expect(followCheck.retry).toHaveBeenCalledTimes(1);
    expect(onFollow).not.toHaveBeenCalled();
  });
});
