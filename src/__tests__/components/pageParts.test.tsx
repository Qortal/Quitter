import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  markStartupSettled,
  resetStartupSettled,
} from '../../utils/startupSettled';

// Which page files have loaded: each stand-in records itself when imported.
const loaded = vi.hoisted(() => new Set<string>());

vi.mock('../../components/SettingsPage', () => {
  loaded.add('settings');
  return { SettingsPage: () => null };
});
vi.mock('../../components/BlockedUsersPage', () => {
  loaded.add('blocked');
  return { BlockedUsersPage: () => null };
});
vi.mock('../../components/BookmarksPage', () => {
  loaded.add('bookmarks');
  return { BookmarksPage: () => null };
});
vi.mock('../../components/SearchPage', () => {
  loaded.add('search');
  return { SearchPage: () => null };
});
vi.mock('../../components/NotificationsPage', () => {
  loaded.add('notifications');
  return { NotificationsPage: () => null };
});
vi.mock('../../components/GroupsPage', () => {
  loaded.add('groups');
  return { GroupsPage: () => null };
});
vi.mock('../../components/FollowersList', () => {
  loaded.add('followers');
  return { FollowersList: () => null };
});
vi.mock('../../components/UserFollowingList', () => {
  loaded.add('following');
  return { UserFollowingList: () => null };
});
vi.mock('../../components/superlikes/SuperLikeDialog', () => {
  loaded.add('superlike');
  return { SuperLikeDialog: () => null };
});

import { preloadPagePartsWhenIdle } from '../../components/pageParts';

describe('preloadPagePartsWhenIdle', () => {
  afterEach(() => {
    markStartupSettled();
  });

  it('loads every page once Torq has opened, not before', async () => {
    resetStartupSettled();
    const stop = preloadPagePartsWhenIdle();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(loaded.size).toBe(0);

    markStartupSettled();
    await vi.waitFor(() => expect(loaded.size).toBe(9), { timeout: 4000 });
    expect([...loaded].sort()).toEqual([
      'blocked',
      'bookmarks',
      'followers',
      'following',
      'groups',
      'notifications',
      'search',
      'settings',
      'superlike',
    ]);
    stop();
  });
});
