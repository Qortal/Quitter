import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  objectToBase64: vi.fn(async (value: unknown) => `b64:${JSON.stringify(value)}`),
}));

const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

import {
  buildSettingsIdentifier,
  collectSettingsSnapshot,
  fetchSettingsFromQdn,
  normalizeSettingsSnapshot,
} from '../../utils/settingsQdn';
import { UI_THEME_HUB, UI_THEME_QUITTER } from '../../state/global/settings';

const makeOps = (settingsHash = 'SETTINGS_HASH') => ({
  hashString: vi.fn(async (input: string) =>
    input === 'settings' ? settingsHash : `${input}_HASH`
  ),
});

const sampleValues = {
  uiTheme: UI_THEME_QUITTER,
  trendingEnabled: false,
  expandNestedReplies: false,
  sidePanelsHideOnScroll: false,
  nameSwitcherOnHome: true,
  rightPanelNotificationsEnabled: false,
  notificationAlerts: false,
  notificationSound: true,
  followedPostNotificationsHidden: false,
  subscriptionsEnabled: false,
  editHistoryEnabled: false,
  revsHidden: true,
  hiddenWords: ['spam', 'buy now'],
  hiddenUsers: ['bob'],
};

describe('settingsQdn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds a stable settings identifier from the settings entity', async () => {
    const ops = makeOps();
    await expect(buildSettingsIdentifier(ops)).resolves.toBe('SETTINGS_HASH');
    expect(ops.hashString).toHaveBeenCalledWith('settings', 14);
  });

  it('normalizes unknown themes and trims hidden lists', () => {
    const snapshot = normalizeSettingsSnapshot({
      uiTheme: 'neon',
      trendingEnabled: false,
      hiddenWords: ['  spam  ', 'spam', 'buy now'],
      hiddenUsers: ['@Bob', 'bob'],
      updatedAt: 42,
    });

    expect(snapshot).toMatchObject({
      version: 1,
      uiTheme: UI_THEME_HUB,
      trendingEnabled: false,
      expandNestedReplies: true,
      subscriptionsEnabled: false,
      editHistoryEnabled: false,
      sidePanelsHideOnScroll: true,
      nameSwitcherOnHome: false,
      hiddenWords: ['spam', 'buy now'],
      hiddenUsers: ['Bob'],
      updatedAt: 42,
    });
  });

  it('reads a settings document wrapped in data', () => {
    expect(
      normalizeSettingsSnapshot({
        data: {
          uiTheme: UI_THEME_QUITTER,
          notificationAlerts: false,
          hiddenUsers: ['carol'],
          updatedAt: 9,
        },
      })
    ).toMatchObject({
      uiTheme: UI_THEME_QUITTER,
      notificationAlerts: false,
      hiddenUsers: ['carol'],
      updatedAt: 9,
    });
  });

  it('returns null for unrelated QDN payloads', () => {
    expect(normalizeSettingsSnapshot({ text: 'hello' })).toBeNull();
    expect(normalizeSettingsSnapshot(null)).toBeNull();
  });

  it('keeps every setting in the snapshot a backup holds', () => {
    const snapshot = collectSettingsSnapshot(sampleValues, 1234);

    expect(snapshot).toMatchObject({
      uiTheme: UI_THEME_QUITTER,
      hiddenWords: ['spam', 'buy now'],
      editHistoryEnabled: false,
      nameSwitcherOnHome: true,
      revsHidden: true,
      followedPostNotificationsHidden: false,
      updatedAt: 1234,
    });
    expect(normalizeSettingsSnapshot(snapshot)).toEqual(snapshot);
  });

  it('keeps Subscriptions too, so Restore brings it back', () => {
    const snapshot = collectSettingsSnapshot(
      { ...sampleValues, subscriptionsEnabled: true },
      1
    );
    const saved = JSON.parse(JSON.stringify(snapshot));
    expect(normalizeSettingsSnapshot(saved)?.subscriptionsEnabled).toBe(true);
  });

  it('leaves light or dark out: Hub on another device may show the other', () => {
    const withMode = { ...sampleValues, colorMode: 'light' };

    expect(collectSettingsSnapshot(withMode, 1)).not.toHaveProperty(
      'colorMode'
    );
    expect(
      normalizeSettingsSnapshot({ ...withMode, version: 1 })
    ).not.toHaveProperty('colorMode');
  });

  it('shows Revs for settings saved before Revs existed', () => {
    const { revsHidden, ...older } = sampleValues;
    expect(revsHidden).toBe(true);
    expect(normalizeSettingsSnapshot({ ...older, version: 1 })?.revsHidden).toBe(
      false
    );
  });

  it('hides posts from people you follow for settings saved before the choice existed', () => {
    const { followedPostNotificationsHidden, ...older } = sampleValues;
    expect(followedPostNotificationsHidden).toBe(false);
    expect(
      normalizeSettingsSnapshot({ ...older, version: 1 })
        ?.followedPostNotificationsHidden
    ).toBe(true);
  });

  it('offers new Revs to the feed unless that was turned off', () => {
    expect(
      normalizeSettingsSnapshot({ ...sampleValues, version: 1 })?.revPostOffer
    ).toBe(true);
    expect(
      normalizeSettingsSnapshot({
        ...sampleValues,
        revPostOffer: false,
        version: 1,
      })?.revPostOffer
    ).toBe(false);
  });

  it('keeps the Rev heads in the top bar unless they were turned off', () => {
    expect(
      normalizeSettingsSnapshot({ ...sampleValues, version: 1 })?.revTopBar
    ).toBe(true);
    expect(
      normalizeSettingsSnapshot({ ...sampleValues, revTopBar: false, version: 1 })
        ?.revTopBar
    ).toBe(false);
    expect(collectSettingsSnapshot(sampleValues, 5).revTopBar).toBe(true);
  });

  it('keeps Home’s top bar unless it was turned off', () => {
    expect(
      normalizeSettingsSnapshot({ ...sampleValues, version: 1 })?.homeTopBar
    ).toBe(true);
    expect(
      normalizeSettingsSnapshot({ ...sampleValues, homeTopBar: false, version: 1 })
        ?.homeTopBar
    ).toBe(false);
    expect(collectSettingsSnapshot(sampleValues, 5).homeTopBar).toBe(true);
  });

  it('reads the most recently saved settings from QDN', async () => {
    qortalRequestMock.mockResolvedValueOnce({
      ...collectSettingsSnapshot(sampleValues, 99),
    });

    await expect(fetchSettingsFromQdn('alice', makeOps())).resolves.toMatchObject({
      uiTheme: UI_THEME_QUITTER,
      trendingEnabled: false,
      expandNestedReplies: false,
      nameSwitcherOnHome: true,
      revsHidden: true,
      followedPostNotificationsHidden: false,
      hiddenWords: ['spam', 'buy now'],
      hiddenUsers: ['bob'],
      updatedAt: 99,
    });
  });

  it('passes on a failed fetch, so it is not taken for nothing saved', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('timeout'));
    await expect(fetchSettingsFromQdn('alice', makeOps())).rejects.toThrow(
      'timeout'
    );
  });

  it('reads a base64 settings document from QDN', async () => {
    const snapshot = collectSettingsSnapshot(sampleValues, 20);
    qortalRequestMock.mockResolvedValueOnce(btoa(JSON.stringify(snapshot)));

    await expect(fetchSettingsFromQdn('alice', makeOps())).resolves.toMatchObject({
      uiTheme: UI_THEME_QUITTER,
      hiddenUsers: ['bob'],
      updatedAt: 20,
    });
  });
});
