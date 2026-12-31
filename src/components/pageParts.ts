import { lazyPart } from '../utils/lazyPart';
import { afterStartup, whenIdle } from '../utils/startupSettled';

/*
 * Pages and dialogs Home doesn't show, each in a file of its own, so Torq
 * opens without them. They load once Home's first page is in and Torq is
 * idle, so the first tap on one still opens it at once.
 */

const settings = lazyPart(
  () => import('./SettingsPage'),
  (module) => module.SettingsPage
);
const blockedUsers = lazyPart(
  () => import('./BlockedUsersPage'),
  (module) => module.BlockedUsersPage
);
const bookmarks = lazyPart(
  () => import('./BookmarksPage'),
  (module) => module.BookmarksPage
);
const search = lazyPart(
  () => import('./SearchPage'),
  (module) => module.SearchPage
);
const notifications = lazyPart(
  () => import('./NotificationsPage'),
  (module) => module.NotificationsPage
);
const groups = lazyPart(
  () => import('./GroupsPage'),
  (module) => module.GroupsPage
);
const followers = lazyPart(
  () => import('./FollowersList'),
  (module) => module.FollowersList
);
const following = lazyPart(
  () => import('./UserFollowingList'),
  (module) => module.UserFollowingList
);
const chain = lazyPart(
  () => import('./chain/ChainPage'),
  (module) => module.ChainPage
);
const superLikeDialog = lazyPart(
  () => import('./superlikes/SuperLikeDialog'),
  (module) => module.SuperLikeDialog
);

export const SettingsPage = settings.Part;
export const BlockedUsersPage = blockedUsers.Part;
export const BookmarksPage = bookmarks.Part;
export const SearchPage = search.Part;
export const NotificationsPage = notifications.Part;
export const GroupsPage = groups.Part;
export const FollowersList = followers.Part;
export const UserFollowingList = following.Part;
export const SuperLikeDialog = superLikeDialog.Part;
export const ChainPage = chain.Part;

const parts = [
  settings,
  blockedUsers,
  bookmarks,
  search,
  notifications,
  groups,
  followers,
  following,
  superLikeDialog,
  chain,
];

/** Loads the parts above once Torq has opened and is idle. */
export function preloadPagePartsWhenIdle(): () => void {
  let cancelIdle: (() => void) | null = null;
  const cancelStart = afterStartup(() => {
    cancelIdle = whenIdle(() => {
      for (const part of parts) part.preload();
    });
  });
  return () => {
    cancelStart();
    cancelIdle?.();
  };
}
