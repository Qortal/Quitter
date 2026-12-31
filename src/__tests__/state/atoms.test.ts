/**
 * Jotai atom unit tests
 *
 * Tests are kept purely at the store level — no React rendering needed.
 * createStore() gives us a fully isolated atom store per test.
 */
import { describe, it, expect, vi } from 'vitest';
import { createStore } from 'jotai';

// --- follows atoms ---
import {
  followedUsersAtom,
  isLoadingFollowsAtom,
  followsErrorAtom,
  type FollowedUser,
} from '../../state/global/follows';

// --- blockedNames atoms ---
import {
  blockedNamesAtom,
  isLoadingBlockedNamesAtom,
  blockedNamesErrorAtom,
  hasFetchedBlockedNamesAtom,
} from '../../state/global/blockedNames';

// --- notifications atoms ---
import {
  notificationsAtom,
  isLoadingNotificationsAtom,
  notificationsErrorAtom,
  hasUnreadNotificationsAtom,
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
  shownNotificationIdsAtom,
  notificationsUserNameAtom,
  type Notification,
} from '../../state/global/notifications';

// --- nameValidation atom ---
import { nameValidationCacheAtom } from '../../state/global/nameValidation';
import { pinnedPostsByUserAtom } from '../../state/global/pins';
import { bookmarksStoreAtom } from '../../state/global/bookmarks';
import { emptyBookmarkStore } from '../../utils/bookmarkHelpers';
import {
  colorModeAtom,
  COLOR_MODE_STORAGE_KEY,
  expandNestedRepliesAtom,
  hiddenUsersAtom,
  hiddenWordsAtom,
  normalizeColorMode,
  rightPanelNotificationsEnabledAtom,
  shouldHideRightPanel,
  sidePanelsHideOnScrollAtom,
  trendingEnabledAtom,
  uiThemeAtom,
  UI_THEME_HUB,
  UI_THEME_QUITTER,
} from '../../state/global/settings';
import {
  addOptimisticReply,
  confirmOptimisticReply,
  createOptimisticReply,
  optimisticRepliesAtom,
  removeOptimisticReply,
} from '../../state/global/optimisticReplies';
import {
  clearOptimisticVote,
  optimisticVotesAtom,
  setOptimisticVote,
} from '../../state/global/polls';

const makeUser = (userName: string): FollowedUser => ({
  userName,
  followIdentifier: `id-${userName}`,
  timestamp: Date.now(),
});

const makeNotification = (id: string): Notification => ({
  id,
  type: 'mention',
  userName: 'alice',
  message: `@alice mentioned you`,
  timestamp: Date.now(),
  unread: true,
});

// ---------------------------------------------------------------------------
// follows atoms
// ---------------------------------------------------------------------------
describe('follows atoms', () => {
  it('followedUsersAtom starts empty', () => {
    const store = createStore();
    expect(store.get(followedUsersAtom)).toEqual([]);
  });

  it('followedUsersAtom can be set and retrieved', () => {
    const store = createStore();
    const users = [makeUser('bob'), makeUser('carol')];
    store.set(followedUsersAtom, users);
    expect(store.get(followedUsersAtom)).toEqual(users);
  });

  it('isLoadingFollowsAtom starts false', () => {
    const store = createStore();
    expect(store.get(isLoadingFollowsAtom)).toBe(false);
  });

  it('isLoadingFollowsAtom can be set to true', () => {
    const store = createStore();
    store.set(isLoadingFollowsAtom, true);
    expect(store.get(isLoadingFollowsAtom)).toBe(true);
  });

  it('followsErrorAtom starts null', () => {
    const store = createStore();
    expect(store.get(followsErrorAtom)).toBeNull();
  });

  it('followsErrorAtom can store an error message', () => {
    const store = createStore();
    store.set(followsErrorAtom, 'QDN timeout');
    expect(store.get(followsErrorAtom)).toBe('QDN timeout');
  });

  it('each store instance is isolated', () => {
    const storeA = createStore();
    const storeB = createStore();
    store.set(followedUsersAtom, [makeUser('dave')]);
    expect(storeB.get(followedUsersAtom)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// blockedNames atoms
// ---------------------------------------------------------------------------
describe('blockedNames atoms', () => {
  it('blockedNamesAtom starts as empty Set', () => {
    const store = createStore();
    expect(store.get(blockedNamesAtom)).toEqual(new Set());
  });

  it('blockedNamesAtom can hold a Set of names', () => {
    const store = createStore();
    store.set(blockedNamesAtom, new Set(['spammer', 'bot']));
    expect(store.get(blockedNamesAtom).has('spammer')).toBe(true);
    expect(store.get(blockedNamesAtom).has('bot')).toBe(true);
    expect(store.get(blockedNamesAtom).size).toBe(2);
  });

  it('isLoadingBlockedNamesAtom starts false', () => {
    const store = createStore();
    expect(store.get(isLoadingBlockedNamesAtom)).toBe(false);
  });

  it('blockedNamesErrorAtom starts null', () => {
    const store = createStore();
    expect(store.get(blockedNamesErrorAtom)).toBeNull();
  });

  it('hasFetchedBlockedNamesAtom starts false', () => {
    const store = createStore();
    expect(store.get(hasFetchedBlockedNamesAtom)).toBe(false);
  });

  it('hasFetchedBlockedNamesAtom can be set to true', () => {
    const store = createStore();
    store.set(hasFetchedBlockedNamesAtom, true);
    expect(store.get(hasFetchedBlockedNamesAtom)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// notifications atoms
// ---------------------------------------------------------------------------
describe('notifications atoms', () => {
  it('notificationsAtom starts empty', () => {
    const store = createStore();
    expect(store.get(notificationsAtom)).toEqual([]);
  });

  it('notificationsAtom can be set with notification objects', () => {
    const store = createStore();
    const notes = [makeNotification('n1'), makeNotification('n2')];
    store.set(notificationsAtom, notes);
    expect(store.get(notificationsAtom)).toHaveLength(2);
    expect(store.get(notificationsAtom)[0].id).toBe('n1');
  });

  it('isLoadingNotificationsAtom starts false', () => {
    const store = createStore();
    expect(store.get(isLoadingNotificationsAtom)).toBe(false);
  });

  it('notificationsErrorAtom starts null', () => {
    const store = createStore();
    expect(store.get(notificationsErrorAtom)).toBeNull();
  });

  it('hasUnreadNotificationsAtom starts false', () => {
    const store = createStore();
    expect(store.get(hasUnreadNotificationsAtom)).toBe(false);
  });

  it('hasUnreadNotificationsAtom can be toggled', () => {
    const store = createStore();
    store.set(hasUnreadNotificationsAtom, true);
    expect(store.get(hasUnreadNotificationsAtom)).toBe(true);
    store.set(hasUnreadNotificationsAtom, false);
    expect(store.get(hasUnreadNotificationsAtom)).toBe(false);
  });

  it('notificationSnackbarEnabledAtom defaults to true', () => {
    const store = createStore();
    expect(store.get(notificationSnackbarEnabledAtom)).toBe(true);
  });

  it('notificationSoundEnabledAtom defaults to true', () => {
    const store = createStore();
    expect(store.get(notificationSoundEnabledAtom)).toBe(true);
  });

  it('shownNotificationIdsAtom starts empty', () => {
    const store = createStore();
    expect(store.get(shownNotificationIdsAtom)).toEqual([]);
  });

  it('shownNotificationIdsAtom can accumulate IDs', () => {
    const store = createStore();
    store.set(shownNotificationIdsAtom, ['id-1', 'id-2']);
    expect(store.get(shownNotificationIdsAtom)).toContain('id-1');
    expect(store.get(shownNotificationIdsAtom)).toContain('id-2');
  });

  it('notificationsUserNameAtom starts null', () => {
    const store = createStore();
    expect(store.get(notificationsUserNameAtom)).toBeNull();
  });

  it('notificationsUserNameAtom can be set to a username', () => {
    const store = createStore();
    store.set(notificationsUserNameAtom, 'alice');
    expect(store.get(notificationsUserNameAtom)).toBe('alice');
  });
});

// ---------------------------------------------------------------------------
// nameValidation atom
// ---------------------------------------------------------------------------
describe('nameValidationCacheAtom', () => {
  it('starts as an empty Map', () => {
    const store = createStore();
    expect(store.get(nameValidationCacheAtom)).toEqual(new Map());
  });

  it('can store and retrieve a cached entry', () => {
    const store = createStore();
    const entry = { exists: true, data: null, timestamp: Date.now() };
    store.set(nameValidationCacheAtom, new Map([['alice', entry]]));
    expect(store.get(nameValidationCacheAtom).get('alice')).toEqual(entry);
  });

  it('stores are isolated — changes in one do not affect another', () => {
    const storeA = createStore();
    const storeB = createStore();
    storeA.set(nameValidationCacheAtom, new Map([['bob', { exists: true, data: null, timestamp: 0 }]]));
    expect(storeB.get(nameValidationCacheAtom).size).toBe(0);
  });
});

describe('settings atoms', () => {
  it('leaves trending off by default and can store hidden words', () => {
    const store = createStore();
    expect(store.get(trendingEnabledAtom)).toBe(false);
    expect(store.get(hiddenWordsAtom)).toEqual([]);
    store.set(trendingEnabledAtom, false);
    store.set(hiddenWordsAtom, ['spam']);
    expect(store.get(trendingEnabledAtom)).toBe(false);
    expect(store.get(hiddenWordsAtom)).toEqual(['spam']);
    expect(store.get(hiddenUsersAtom)).toEqual([]);
    store.set(hiddenUsersAtom, ['bob']);
    expect(store.get(hiddenUsersAtom)).toEqual(['bob']);
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_HUB);
    store.set(uiThemeAtom, UI_THEME_QUITTER);
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_QUITTER);
  });

  it('follows Hub for light or dark until this device picks one', async () => {
    const store = createStore();
    expect(store.get(colorModeAtom)).toBe('hub');
    store.set(colorModeAtom, 'dark');
    expect(store.get(colorModeAtom)).toBe('dark');
    expect(localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe('"dark"');

    // Read when Torq loads, so the first render is already in it.
    vi.resetModules();
    const fresh = await import('../../state/global/settings');
    expect(createStore().get(fresh.colorModeAtom)).toBe('dark');
    localStorage.removeItem(COLOR_MODE_STORAGE_KEY);

    expect(normalizeColorMode('light')).toBe('light');
    expect(normalizeColorMode('dark')).toBe('dark');
    expect(normalizeColorMode('dim')).toBe('hub');
    expect(normalizeColorMode(undefined)).toBe('hub');
  });

  it('shows right-panel notifications by default and hides the panel only when both widgets are off', () => {
    const store = createStore();
    expect(store.get(rightPanelNotificationsEnabledAtom)).toBe(true);
    store.set(rightPanelNotificationsEnabledAtom, false);
    expect(store.get(rightPanelNotificationsEnabledAtom)).toBe(false);
    expect(shouldHideRightPanel(true, false)).toBe(false);
    expect(shouldHideRightPanel(false, true)).toBe(false);
    expect(shouldHideRightPanel(false, false)).toBe(true);
  });

  it('hides side panels on scroll by default', () => {
    localStorage.setItem('torq-side-panels-hide-on-scroll', 'true');
    const store = createStore();
    expect(store.get(sidePanelsHideOnScrollAtom)).toBe(true);
    store.set(sidePanelsHideOnScrollAtom, false);
    expect(store.get(sidePanelsHideOnScrollAtom)).toBe(false);
  });

  it('expands nested reply threads by default', () => {
    const store = createStore();
    expect(store.get(expandNestedRepliesAtom)).toBe(true);
    store.set(expandNestedRepliesAtom, false);
    expect(store.get(expandNestedRepliesAtom)).toBe(false);
  });
});

describe('bookmarks atoms', () => {
  it('bookmarksStoreAtom starts empty', () => {
    const store = createStore();
    expect(store.get(bookmarksStoreAtom)).toEqual(emptyBookmarkStore());
  });
});

describe('pins atoms', () => {
  it('pinnedPostsByUserAtom starts empty', () => {
    const store = createStore();
    expect(store.get(pinnedPostsByUserAtom)).toEqual({});
  });

  it('can store a fetched pin for a user', () => {
    const store = createStore();
    store.set(pinnedPostsByUserAtom, {
      alice: {
        pin: { postIdentifier: 'POST_1', postName: 'alice' },
        fetched: true,
      },
    });
    expect(store.get(pinnedPostsByUserAtom).alice?.pin?.postIdentifier).toBe(
      'POST_1'
    );
  });
});

describe('optimistic replies', () => {
  it('keeps the formatting the author wrote while the publish confirms', () => {
    // A reply published with italic showed as flat text until QDN caught up,
    // because the placeholder card carried only the plain text.
    const reply = createOptimisticReply({
      parentId: 'post-1',
      userName: 'alice',
      text: "If it's real crypto",
      richText: "If it's <i>real</i> crypto",
      plainLinks: ['qortal://APP/Q-Tube/video/Alice/vid'],
    });

    expect(reply.richText).toBe("If it's <i>real</i> crypto");
    expect(reply.plainLinks).toEqual(['qortal://APP/Q-Tube/video/Alice/vid']);
  });

  it('leaves richText off an unformatted reply', () => {
    const reply = createOptimisticReply({
      parentId: 'post-1',
      userName: 'alice',
      text: 'plain',
      richText: '   ',
    });

    expect(reply.richText).toBeUndefined();
    expect('plainLinks' in reply).toBe(false);
  });

  it('creates a text preview and can confirm or roll back', () => {
    const store = createStore();
    const reply = createOptimisticReply({
      parentId: 'post-1',
      userName: 'alice',
      text: '  hey @{Jane Doe} ',
      media: [{ type: 'image' }],
    });

    expect(reply.text).toBe('hey @Jane Doe');
    expect(reply.mediaLabel).toBeUndefined();
    expect(
      createOptimisticReply({
        parentId: 'post-1',
        userName: 'alice',
        text: '',
        poll: {
          options: [
            { id: 'opt_1', text: 'Yes' },
            { id: 'opt_2', text: 'No' },
          ],
        },
      }).mediaLabel
    ).toBe('Started a poll');
    expect(
      createOptimisticReply({
        parentId: 'post-1',
        userName: 'alice',
        text: '',
        media: [{ type: 'gif' }],
      }).mediaLabel
    ).toBe('Shared a GIF');

    store.set(optimisticRepliesAtom, addOptimisticReply([], reply));
    expect(store.get(optimisticRepliesAtom)).toHaveLength(1);

    store.set(
      optimisticRepliesAtom,
      confirmOptimisticReply(store.get(optimisticRepliesAtom), reply.id, 'reply-1')
    );
    expect(store.get(optimisticRepliesAtom)[0].publishedId).toBe('reply-1');

    store.set(
      optimisticRepliesAtom,
      removeOptimisticReply(store.get(optimisticRepliesAtom), reply.id)
    );
    expect(store.get(optimisticRepliesAtom)).toEqual([]);
  });
});

describe('optimistic poll votes', () => {
  it('records and clears a vote', () => {
    const store = createStore();
    store.set(
      optimisticVotesAtom,
      setOptimisticVote({}, {
        postId: 'post-1',
        optionId: 'opt_2',
        previousOptionId: 'opt_1',
        userName: 'alice',
      })
    );
    expect(store.get(optimisticVotesAtom)['post-1'].optionId).toBe('opt_2');
    store.set(
      optimisticVotesAtom,
      clearOptimisticVote(store.get(optimisticVotesAtom), 'post-1')
    );
    expect(store.get(optimisticVotesAtom)).toEqual({});
  });
});

// Workaround: the isolated-store test above references `store` which is storeA
const store = createStore();
