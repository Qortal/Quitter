export type ProfileTabId =
  | 'posts'
  | 'group-posts'
  | 'revs'
  | 'replies'
  | 'likes'
  | 'followers'
  | 'following';

export interface ProfileTab {
  id: ProfileTabId;
  label: string;
  /** Added to /user/:name for this tab's address. */
  suffix: string;
  testId: string;
}

/** In the order they appear, which is also the order a swipe moves through. */
export const PROFILE_TABS: readonly ProfileTab[] = [
  { id: 'posts', label: 'Posts', suffix: '', testId: 'profile-tab-posts' },
  {
    id: 'group-posts',
    label: 'Sub Posts',
    suffix: '/group-posts',
    testId: 'profile-tab-sub-posts',
  },
  { id: 'revs', label: 'Revs', suffix: '/revs', testId: 'profile-tab-revs' },
  {
    id: 'replies',
    label: 'Replies',
    suffix: '/replies',
    testId: 'profile-tab-replies',
  },
  {
    id: 'likes',
    label: 'Likes',
    suffix: '/likes',
    testId: 'profile-tab-likes',
  },
  {
    id: 'followers',
    label: 'Followers',
    suffix: '/followers',
    testId: 'profile-tab-followers',
  },
  {
    id: 'following',
    label: 'Following',
    suffix: '/following',
    testId: 'profile-tab-following',
  },
];

function withoutTabs(...ids: ProfileTabId[]): readonly ProfileTab[] {
  return PROFILE_TABS.filter((tab) => !ids.includes(tab.id));
}

// Made once, so the same tabs are always the same list.
const WITHOUT_SUB_POSTS = withoutTabs('group-posts');
const WITHOUT_REVS = withoutTabs('revs');
const WITHOUT_EITHER = withoutTabs('group-posts', 'revs');

/**
 * Sub Posts only shows for a profile with a subscription, and Revs only
 * while they are on in Settings.
 */
export function visibleProfileTabs(
  showSubPosts: boolean,
  showRevs = true
): readonly ProfileTab[] {
  if (showRevs) return showSubPosts ? PROFILE_TABS : WITHOUT_SUB_POSTS;
  return showSubPosts ? WITHOUT_REVS : WITHOUT_EITHER;
}

// The whole address, so someone named "likes" opens on Posts, not Likes.
const PROFILE_TAB_ROUTE =
  /^(\/user\/[^/]+)(?:\/(group-posts|revs|replies|likes|followers|following))?\/?$/;

/** /user/:name for any tab of that profile, otherwise null. */
export function profileBasePath(pathname: string): string | null {
  return pathname.match(PROFILE_TAB_ROUTE)?.[1] ?? null;
}

/** A tab that isn't showing opens Posts instead. */
export function profileTabFromPath(
  pathname: string,
  showSubPosts: boolean,
  showRevs = true
): ProfileTabId {
  const match = pathname.match(PROFILE_TAB_ROUTE);
  const id = (match?.[2] ?? 'posts') as ProfileTabId;
  if (id === 'group-posts' && !showSubPosts) return 'posts';
  if (id === 'revs' && !showRevs) return 'posts';
  return id;
}

export function profileTabPath(userName: string, id: ProfileTabId): string {
  const tab = PROFILE_TABS.find((entry) => entry.id === id);
  return `/user/${userName}${tab?.suffix ?? ''}`;
}

/**
 * Whether every tab fits side by side: each label (measured at its bold
 * width) plus its side padding.
 */
export function tabsFit(
  labelWidths: readonly number[],
  padding: number,
  width: number
): boolean {
  const needed = labelWidths.reduce((sum, label) => sum + label + padding, 0);
  return needed <= width;
}

/** The scroll offset that puts a tab in the middle of a scrolling strip. */
export function centredScrollLeft(
  tabLeft: number,
  tabWidth: number,
  viewWidth: number,
  scrollWidth: number
): number {
  const max = scrollWidth - viewWidth;
  if (max <= 0) return 0;
  const centred = tabLeft + tabWidth / 2 - viewWidth / 2;
  return Math.round(Math.max(0, Math.min(max, centred)));
}
