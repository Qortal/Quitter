import { describe, it, expect, afterEach, vi } from 'vitest';
import { createStore } from 'jotai';
import {
  HIDDEN_WORDS_STORAGE_KEY,
  RIGHT_PANEL_NOTIFICATIONS_STORAGE_KEY,
} from '../../state/global/settings';

describe('settings read at first paint', () => {
  afterEach(() => {
    localStorage.removeItem(RIGHT_PANEL_NOTIFICATIONS_STORAGE_KEY);
    localStorage.removeItem(HIDDEN_WORDS_STORAGE_KEY);
  });

  // Read only after mounting, the default showed first: the right panel's
  // notifications and posts with hidden words flashed on screen.
  it('gives the stored choice from the first read, not the default', async () => {
    localStorage.setItem(RIGHT_PANEL_NOTIFICATIONS_STORAGE_KEY, 'false');
    localStorage.setItem(HIDDEN_WORDS_STORAGE_KEY, JSON.stringify(['spam']));
    // As when Torq opens: the settings are read as their module loads.
    vi.resetModules();
    const { hiddenWordsAtom, rightPanelNotificationsEnabledAtom } =
      await import('../../state/global/settings');
    const store = createStore();

    expect(store.get(rightPanelNotificationsEnabledAtom)).toBe(false);
    expect(store.get(hiddenWordsAtom)).toEqual(['spam']);
  });
});
