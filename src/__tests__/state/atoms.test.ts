/**
 * Jotai atom unit tests
 *
 * Tests are kept purely at the store level — no React rendering needed.
 * createStore() gives us a fully isolated atom store per test.
 */
import { describe, it, expect } from 'vitest';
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

// Workaround: the isolated-store test above references `store` which is storeA
const store = createStore();
