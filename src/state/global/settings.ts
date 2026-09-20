import { atomWithStorage } from 'jotai/utils';
import {
  UI_THEME_HUB,
  isUiThemeId,
  type TorqUiThemeId,
} from '../../styles/theme/theme';

export const TRENDING_ENABLED_STORAGE_KEY = 'torq-trending-enabled';
export const HIDDEN_WORDS_STORAGE_KEY = 'torq-hidden-words';
export const HIDDEN_USERS_STORAGE_KEY = 'torq-hidden-users';
export const UI_THEME_STORAGE_KEY = 'torq-ui-theme-v2';

export type { TorqUiThemeId };
export { UI_THEME_QUITTER, UI_THEME_HUB } from '../../styles/theme/theme';

export const trendingEnabledAtom = atomWithStorage<boolean>(
  TRENDING_ENABLED_STORAGE_KEY,
  true
);

export const hiddenWordsAtom = atomWithStorage<string[]>(
  HIDDEN_WORDS_STORAGE_KEY,
  []
);

export const hiddenUsersAtom = atomWithStorage<string[]>(
  HIDDEN_USERS_STORAGE_KEY,
  []
);

export const uiThemeAtom = atomWithStorage<TorqUiThemeId>(
  UI_THEME_STORAGE_KEY,
  UI_THEME_HUB
);

export function normalizeUiTheme(value: unknown): TorqUiThemeId {
  return isUiThemeId(value) ? value : UI_THEME_HUB;
}
