import type { Atom, WritableAtom, createStore } from 'jotai';
import {
  EDIT_HISTORY_ENABLED_STORAGE_KEY,
  EXPAND_NESTED_REPLIES_STORAGE_KEY,
  FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
  HIDDEN_USERS_STORAGE_KEY,
  HIDDEN_WORDS_STORAGE_KEY,
  HOME_TOP_BAR_STORAGE_KEY,
  NAME_SWITCHER_ON_HOME_STORAGE_KEY,
  REV_POST_OFFER_STORAGE_KEY,
  REV_TOP_BAR_STORAGE_KEY,
  REVS_HIDDEN_STORAGE_KEY,
  RIGHT_PANEL_NOTIFICATIONS_STORAGE_KEY,
  SIDE_PANELS_HIDE_ON_SCROLL_STORAGE_KEY,
  SUBSCRIPTIONS_ENABLED_STORAGE_KEY,
  TRENDING_ENABLED_STORAGE_KEY,
  UI_THEME_STORAGE_KEY,
  editHistoryEnabledAtom,
  expandNestedRepliesAtom,
  followedPostNotificationsHiddenAtom,
  hiddenUsersAtom,
  hiddenWordsAtom,
  homeTopBarAtom,
  nameSwitcherOnHomeAtom,
  revPostOfferAtom,
  revTopBarAtom,
  revsHiddenAtom,
  rightPanelNotificationsEnabledAtom,
  sidePanelsHideOnScrollAtom,
  subscriptionsEnabledAtom,
  trendingEnabledAtom,
  uiThemeAtom,
} from '../state/global/settings';
import {
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
} from '../state/global/notifications';
import { collectSettingsSnapshot, type SettingsValues } from './settingsQdn';

type Store = ReturnType<typeof createStore>;

/** The settings a backup holds. Light or dark stays with the device. */
export function readSettings(store: Store): SettingsValues {
  return {
    uiTheme: store.get(uiThemeAtom),
    trendingEnabled: store.get(trendingEnabledAtom),
    expandNestedReplies: store.get(expandNestedRepliesAtom),
    sidePanelsHideOnScroll: store.get(sidePanelsHideOnScrollAtom),
    nameSwitcherOnHome: store.get(nameSwitcherOnHomeAtom),
    rightPanelNotificationsEnabled: store.get(
      rightPanelNotificationsEnabledAtom
    ),
    notificationAlerts: store.get(notificationSnackbarEnabledAtom),
    notificationSound: store.get(notificationSoundEnabledAtom),
    followedPostNotificationsHidden: store.get(
      followedPostNotificationsHiddenAtom
    ),
    subscriptionsEnabled: store.get(subscriptionsEnabledAtom),
    editHistoryEnabled: store.get(editHistoryEnabledAtom),
    revsHidden: store.get(revsHiddenAtom),
    revPostOffer: store.get(revPostOfferAtom),
    revTopBar: store.get(revTopBarAtom),
    homeTopBar: store.get(homeTopBarAtom),
    hiddenWords: store.get(hiddenWordsAtom),
    hiddenUsers: store.get(hiddenUsersAtom),
  };
}

/** Only what differs is set, so nothing else re-renders or is stored. */
function put<Value>(
  store: Store,
  atom: WritableAtom<Value, [Value], unknown>,
  value: Value
): void {
  if (JSON.stringify(store.get(atom)) !== JSON.stringify(value)) {
    store.set(atom, value);
  }
}

export function writeSettings(store: Store, values: SettingsValues): void {
  const next = collectSettingsSnapshot(values);
  put(store, uiThemeAtom, next.uiTheme);
  put(store, trendingEnabledAtom, next.trendingEnabled);
  put(store, expandNestedRepliesAtom, next.expandNestedReplies);
  put(store, sidePanelsHideOnScrollAtom, next.sidePanelsHideOnScroll);
  put(store, nameSwitcherOnHomeAtom, next.nameSwitcherOnHome);
  put(
    store,
    rightPanelNotificationsEnabledAtom,
    next.rightPanelNotificationsEnabled
  );
  put(store, notificationSnackbarEnabledAtom, next.notificationAlerts);
  put(store, notificationSoundEnabledAtom, next.notificationSound);
  put(
    store,
    followedPostNotificationsHiddenAtom,
    next.followedPostNotificationsHidden
  );
  put(store, subscriptionsEnabledAtom, next.subscriptionsEnabled);
  put(store, editHistoryEnabledAtom, next.editHistoryEnabled);
  put(store, revsHiddenAtom, next.revsHidden);
  put(store, revPostOfferAtom, next.revPostOffer !== false);
  put(store, revTopBarAtom, next.revTopBar !== false);
  put(store, homeTopBarAtom, next.homeTopBar !== false);
  put(store, hiddenWordsAtom, next.hiddenWords);
  put(store, hiddenUsersAtom, next.hiddenUsers);
}

const SETTING_ATOMS: Atom<unknown>[] = [
  uiThemeAtom,
  trendingEnabledAtom,
  expandNestedRepliesAtom,
  sidePanelsHideOnScrollAtom,
  nameSwitcherOnHomeAtom,
  rightPanelNotificationsEnabledAtom,
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
  followedPostNotificationsHiddenAtom,
  subscriptionsEnabledAtom,
  editHistoryEnabledAtom,
  revsHiddenAtom,
  revPostOfferAtom,
  revTopBarAtom,
  homeTopBarAtom,
  hiddenWordsAtom,
  hiddenUsersAtom,
];

/** Calls back when any setting a backup holds changes. */
export function subscribeSettings(
  store: Store,
  listener: () => void
): () => void {
  const stops = SETTING_ATOMS.map((atom) => store.sub(atom, listener));
  return () => stops.forEach((stop) => stop());
}

/** Two sets of settings that are the same give the same text. */
export function settingsFingerprint(values: SettingsValues): string {
  const snapshot: Partial<ReturnType<typeof collectSettingsSnapshot>> =
    collectSettingsSnapshot(values, 0);
  delete snapshot.updatedAt;
  delete snapshot.version;
  return JSON.stringify(snapshot);
}

// Alerts and sound live in IndexedDB, not here: they come back with the
// rest, but don't say whether this device has settings of its own.
const SETTING_STORAGE_KEYS = [
  UI_THEME_STORAGE_KEY,
  TRENDING_ENABLED_STORAGE_KEY,
  EXPAND_NESTED_REPLIES_STORAGE_KEY,
  SIDE_PANELS_HIDE_ON_SCROLL_STORAGE_KEY,
  NAME_SWITCHER_ON_HOME_STORAGE_KEY,
  RIGHT_PANEL_NOTIFICATIONS_STORAGE_KEY,
  FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
  SUBSCRIPTIONS_ENABLED_STORAGE_KEY,
  EDIT_HISTORY_ENABLED_STORAGE_KEY,
  REVS_HIDDEN_STORAGE_KEY,
  REV_POST_OFFER_STORAGE_KEY,
  REV_TOP_BAR_STORAGE_KEY,
  HOME_TOP_BAR_STORAGE_KEY,
  HIDDEN_WORDS_STORAGE_KEY,
  HIDDEN_USERS_STORAGE_KEY,
];

export const SETTINGS_CHANGED_AT_KEY = 'torq-settings-changed-at';

function hasOwnSettings(): boolean {
  try {
    return SETTING_STORAGE_KEYS.some(
      (key) => window.localStorage.getItem(key) !== null
    );
  } catch {
    return false;
  }
}

export function writeSettingsChangedAt(time: number): void {
  try {
    window.localStorage.setItem(SETTINGS_CHANGED_AT_KEY, String(time));
  } catch {
    // Private windows may refuse; the time is only a tie-breaker.
  }
}

/**
 * When the settings on this device last changed, 0 for never. Settings
 * from before this was kept count as changed now, so a backup brings them
 * along rather than replacing them.
 */
export function readSettingsChangedAt(): number {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SETTINGS_CHANGED_AT_KEY);
  } catch {
    return 0;
  }
  if (raw !== null) {
    const time = Number(raw);
    return Number.isFinite(time) && time > 0 ? time : 0;
  }
  const time = hasOwnSettings() ? Date.now() : 0;
  writeSettingsChangedAt(time);
  return time;
}
