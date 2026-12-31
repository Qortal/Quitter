import { atomWithStorage } from 'jotai/utils';
import {
  UI_THEME_HUB,
  isUiThemeId,
  type TorqUiThemeId,
} from '../../styles/theme/theme';

export const TRENDING_ENABLED_STORAGE_KEY = 'torq-trending-enabled-v2';
export const RIGHT_PANEL_NOTIFICATIONS_STORAGE_KEY =
  'torq-right-panel-notifications';
export const EXPAND_NESTED_REPLIES_STORAGE_KEY = 'torq-expand-nested-replies';
export const SIDE_PANELS_HIDE_ON_SCROLL_STORAGE_KEY =
  'torq-side-panels-hide-on-scroll';
export const NAME_SWITCHER_ON_HOME_STORAGE_KEY = 'torq-name-switcher-on-home';
export const SUBSCRIPTIONS_ENABLED_STORAGE_KEY = 'torq-subscriptions-enabled';
export const EDIT_HISTORY_ENABLED_STORAGE_KEY = 'torq-edit-history-enabled';
export const REVS_HIDDEN_STORAGE_KEY = 'torq-revs-hidden';
export const REV_POST_OFFER_STORAGE_KEY = 'torq-rev-post-offer';
export const REV_TOP_BAR_STORAGE_KEY = 'torq-rev-top-bar';
export const HOME_TOP_BAR_STORAGE_KEY = 'torq-home-top-bar';
export const FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY =
  'torq-followed-post-notifications-hidden';
export const HIDDEN_WORDS_STORAGE_KEY = 'torq-hidden-words';
export const HIDDEN_USERS_STORAGE_KEY = 'torq-hidden-users';
// index.html's boot script reads this key too, by its value.
export const UI_THEME_STORAGE_KEY = 'torq-ui-theme-v2';
export const COLOR_MODE_STORAGE_KEY = 'torq-color-mode';

export type { TorqUiThemeId };
export {
  UI_THEME_QUITTER,
  UI_THEME_HUB,
  UI_THEME_X,
  UI_THEME_WHITE,
} from '../../styles/theme/theme';

export const trendingEnabledAtom = atomWithStorage<boolean>(
  TRENDING_ENABLED_STORAGE_KEY,
  false,
  undefined,
  { getOnInit: true }
);

// Read when first used, as the others are, so a stored choice shows from
// the first paint instead of the default flashing first.
export const rightPanelNotificationsEnabledAtom = atomWithStorage<boolean>(
  RIGHT_PANEL_NOTIFICATIONS_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

export const expandNestedRepliesAtom = atomWithStorage<boolean>(
  EXPAND_NESTED_REPLIES_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

/**
 * Encrypted group posts and the Subscribe button.
 * Off until the viewer turns it on, so existing feeds stay public.
 */
export function readSubscriptionsEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return JSON.parse(
      localStorage.getItem(SUBSCRIPTIONS_ENABLED_STORAGE_KEY) || 'false'
    ) === true;
  } catch {
    return false;
  }
}

export const subscriptionsEnabledAtom = atomWithStorage<boolean>(
  SUBSCRIPTIONS_ENABLED_STORAGE_KEY,
  false,
  undefined,
  { getOnInit: true }
);

/** Quiet Edited mark and its history. Off until the viewer turns it on. */
export const editHistoryEnabledAtom = atomWithStorage<boolean>(
  EDIT_HISTORY_ENABLED_STORAGE_KEY,
  false,
  undefined,
  { getOnInit: true }
);

/**
 * Turns Revs off: no Rev heads in the top bar (the Torq logo is back), no
 * rings on avatars, no Revs on profiles. Rev posts in the feed still show.
 */
export const revsHiddenAtom = atomWithStorage<boolean>(
  REVS_HIDDEN_STORAGE_KEY,
  false,
  undefined,
  { getOnInit: true }
);

/**
 * The Rev heads across the top of Home. Off brings back the Torq logo
 * there and moves the + for a new Rev to your avatar by Home's composer,
 * while Revs still play from rings on avatars and from profiles.
 */
export const revTopBarAtom = atomWithStorage<boolean>(
  REV_TOP_BAR_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

/**
 * Home's top bar while it holds only the Torq logo (the Rev heads are off,
 * or Revs are). Off, Home starts with the composer; new posts still pop up
 * at the top. The Rev heads, when on, always have their bar.
 */
export const homeTopBarAtom = atomWithStorage<boolean>(
  HOME_TOP_BAR_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

/**
 * After your Revs are posted, offers to share them to the feed as a Rev
 * post. On until the viewer turns it off.
 */
export const revPostOfferAtom = atomWithStorage<boolean>(
  REV_POST_OFFER_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

/**
 * Leaves out a notification for every new post from people you follow, in
 * Torq and in Hub's alerts. Replies and mentions still come. On until the
 * viewer turns it off.
 */
export const followedPostNotificationsHiddenAtom = atomWithStorage<boolean>(
  FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

/** The same setting, for code that runs outside React. */
export function readFollowedPostNotificationsHidden(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    const stored = localStorage.getItem(
      FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY
    );
    return stored === null ? true : JSON.parse(stored) !== false;
  } catch {
    return true;
  }
}

/** When on, side-column contents scroll with the feed. The column background stays. */
export const sidePanelsHideOnScrollAtom = atomWithStorage<boolean>(
  SIDE_PANELS_HIDE_ON_SCROLL_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

/**
 * Name switcher at the bottom of the left panel instead of the top of Settings.
 * Off until the viewer turns it on. Phones keep it in Settings.
 */
export const nameSwitcherOnHomeAtom = atomWithStorage<boolean>(
  NAME_SWITCHER_ON_HOME_STORAGE_KEY,
  false,
  undefined,
  { getOnInit: true }
);

export function shouldHideRightPanel(
  trendingEnabled: boolean,
  rightPanelNotificationsEnabled: boolean
): boolean {
  return !trendingEnabled && !rightPanelNotificationsEnabled;
}

export const hiddenWordsAtom = atomWithStorage<string[]>(
  HIDDEN_WORDS_STORAGE_KEY,
  [],
  undefined,
  { getOnInit: true }
);

export const hiddenUsersAtom = atomWithStorage<string[]>(
  HIDDEN_USERS_STORAGE_KEY,
  [],
  undefined,
  { getOnInit: true }
);

export const uiThemeAtom = atomWithStorage<TorqUiThemeId>(
  UI_THEME_STORAGE_KEY,
  UI_THEME_HUB,
  undefined,
  { getOnInit: true }
);

export function normalizeUiTheme(value: unknown): TorqUiThemeId {
  return isUiThemeId(value) ? value : UI_THEME_HUB;
}

/** Light or dark: follow Qortal Hub, or keep one. */
export type ColorModeChoice = 'hub' | 'dark' | 'light';

export function normalizeColorMode(value: unknown): ColorModeChoice {
  return value === 'dark' || value === 'light' ? value : 'hub';
}

/**
 * Light or dark on this device only, so not in the QDN settings: Hub on
 * another device may show the other one.
 */
export const colorModeAtom = atomWithStorage<ColorModeChoice>(
  COLOR_MODE_STORAGE_KEY,
  'hub',
  undefined,
  { getOnInit: true }
);
