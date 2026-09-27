import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import { createStore, Provider } from 'jotai';
import { checkGroupHasSubscription } from 'qapp-core';
import { UserFeed } from '../../components/UserFeed';
import { subscriptionsEnabledAtom } from '../../state/global/settings';
import { resetGroupMetadataCache } from '../../utils/groupMetadata';
import { resetProfileSubscriptionCache } from '../../utils/profileSubscriptions';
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
  useQortBalance: () => ({ value: null }),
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

    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    expect(css).toContain('flex-wrap: nowrap');
    expect(css).toContain('overflow-x: auto');
    expect(css).toContain('max-width: 1000px');
    expect(css).toContain('flex: 0 0 auto');

    fireEvent.click(likes);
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
    expect(bio.textContent).toContain('qortal://WEBSITE/Simon%20James');
    expect(followRow.contains(bio)).toBe(false);
    expect(bio.parentElement?.contains(followRow)).toBe(true);
    const link = bio.querySelector('[data-torq-bio-link]');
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

  it('shows subscribers next to followers when a subscription is active', async () => {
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
});

afterEach(() => {
  profileState.current = null;
  authState.current = null;
  identifierOps.current = null;
  vi.mocked(checkGroupHasSubscription).mockReset();
  vi.mocked(checkGroupHasSubscription).mockImplementation(async () => ({
    exists: false,
  }));
  resetGroupMetadataCache();
  resetProfileSubscriptionCache();
  vi.unstubAllGlobals();
  localStorage.removeItem('torq-subscriptions-enabled');
});
