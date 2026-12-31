import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

// The backup's own work is tested in backupSync.test.ts; here, what
// Settings asks of it.
const backupSync = vi.hoisted(() => ({
  saveNow: vi.fn(),
  dismissOffer: vi.fn(),
  restore: vi.fn(),
  stop: vi.fn(),
}));
vi.mock('../../utils/backupSync', () => ({
  createBackupSync: vi.fn(() => backupSync),
}));

vi.mock('../../components/NameSwitcher', () => ({
  NameSwitcher: () => <div data-testid="name-switcher" />,
}));

vi.mock('../../utils/notificationSound', () => ({
  testNotificationSound: vi.fn(),
}));

import { showError, showSuccess, useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { SettingsPage } from '../../components/SettingsPage';
import { TorqStandardHost } from '../../components/torqStandard/TorqStandardHost';
import { useQdnBackupSync } from '../../hooks/useQdnBackup';
import {
  backupStatusAtom,
  qdnBackupEnabledAtom,
  QDN_BACKUP_STORAGE_KEY,
} from '../../state/global/backup';
import { createBackupSync } from '../../utils/backupSync';
import {
  colorModeAtom,
  COLOR_MODE_STORAGE_KEY,
  expandNestedRepliesAtom,
  FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
  followedPostNotificationsHiddenAtom,
  hiddenUsersAtom,
  hiddenWordsAtom,
  nameSwitcherOnHomeAtom,
  rightPanelNotificationsEnabledAtom,
  sidePanelsHideOnScrollAtom,
  subscriptionsEnabledAtom,
  editHistoryEnabledAtom,
  revsHiddenAtom,
  revTopBarAtom,
  homeTopBarAtom,
  trendingEnabledAtom,
  uiThemeAtom,
  UI_THEME_HUB,
  UI_THEME_QUITTER,
  UI_THEME_WHITE,
  UI_THEME_X,
} from '../../state/global/settings';
import { isPublicNodeAtom } from '../../state/global/system';
import {
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
} from '../../state/global/notifications';
import { followedUsersAtom } from '../../state/global/follows';
import { testNotificationSound } from '../../utils/notificationSound';

const qortalRequestMock = vi.fn();

/** The app keeps the backup going; Settings acts on it. */
function BackupHost() {
  useQdnBackupSync();
  return null;
}

function renderSettings(
  onBlockedUsers = vi.fn(),
  seeds: Array<[any, unknown]> = [],
  authName = 'alice'
) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName }) as ReturnType<typeof useGlobal>
  );
  const store = createTestStore([
    [trendingEnabledAtom, false],
    [expandNestedRepliesAtom, true],
    [rightPanelNotificationsEnabledAtom, true],
    [sidePanelsHideOnScrollAtom, true],
    [nameSwitcherOnHomeAtom, false],
    [subscriptionsEnabledAtom, false],
    [hiddenWordsAtom, []],
    [hiddenUsersAtom, []],
    [notificationSnackbarEnabledAtom, true],
    [notificationSoundEnabledAtom, true],
    [followedUsersAtom, []],
    [isPublicNodeAtom, false],
    [uiThemeAtom, UI_THEME_QUITTER],
    ...seeds,
  ]);
  const Wrapper = jotaiWrapper(store);

  const { unmount } = render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <SettingsPage onBlockedUsers={onBlockedUsers} />
        <BackupHost />
        <TorqStandardHost />
      </ThemeProvider>
    </Wrapper>
  );

  return { store, onBlockedUsers, unmount };
}

/** Unfolds More, where the less used settings and the backup are. */
function openMore() {
  fireEvent.click(screen.getByRole('button', { name: /^More/ }));
}

const SAVED_AT = Date.UTC(2026, 11, 4, 21, 5);

function phoneMedia(phone: boolean) {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: phone && query.includes('max-width: 1000px'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue([
      { name: 'Qortal' },
      { name: 'Qortal Justin' },
    ]);
    (globalThis as any).qortalRequest = qortalRequestMock;
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('torq-subscriptions-enabled');
    localStorage.removeItem('torq-edit-history-enabled');
    localStorage.removeItem('torq-name-switcher-on-home');
    localStorage.removeItem(COLOR_MODE_STORAGE_KEY);
    localStorage.removeItem(FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY);
    localStorage.removeItem(QDN_BACKUP_STORAGE_KEY);
  });

  it('opens the changelog from the version button', async () => {
    renderSettings();

    expect(screen.queryByText('First Torq')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Torq 2.0.7' }));
    // Loaded on first open, not with Settings.
    const dialog = await screen.findByRole('dialog', {
      name: /What's new in Torq/,
    });
    expect(dialog).toHaveTextContent('You are on Torq 2.0.7');
    expect(screen.getAllByTestId('changelog-release')).toHaveLength(30);
    // The logo is part of the code, with nothing to download or fail.
    screen.getAllByTestId('changelog-release').forEach((release) => {
      expect(release.querySelector('img')?.getAttribute('src')).toMatch(
        /^data:image\/webp;base64,/
      );
    });
    // Settings has a Revs switch too.
    expect(within(dialog).getByText('Revs')).toBeInTheDocument();
    expect(
      screen.getByText('Cards, side panel, and replies')
    ).toBeInTheDocument();
    expect(screen.getByText('Latest · 2.0.7')).toBeInTheDocument();
    // The newest release is open.
    expect(
      screen.getByText(/A link to an app’s page in Hub’s library/)
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bookie’s open lines, and Rev replies at a glance')
    ).toBeInTheDocument();
    expect(screen.getByText('Polls of pictures')).toBeInTheDocument();
    expect(
      screen.getByText(
        'A new Rev player, comments that come with a link, and tips'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText('Reply chains, Q-Tube reply editing, and longer Revs')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Rev posts, Revs on profiles, and a faster Torq')
    ).toBeInTheDocument();
    expect(screen.getByText('Likes that show at once')).toBeInTheDocument();
    expect(
      screen.getByText('Mention apps and widgets, and poll results')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Quotes from Repost, and polls that finish counting')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Cards and text in your order, and an Unfollowed tab')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Q-Shop cards, and replies from people you hid')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Drafts that wait for you, and quicker name switching')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Vote tags deeper in threads, and full file titles')
    ).toBeInTheDocument();
    expect(
      screen.getByText('SuperLikes, and who can vote in a poll')
    ).toBeInTheDocument();
    expect(
      screen.getByText('A clear view when you pause a Rev')
    ).toBeInTheDocument();
    expect(screen.getByText('PDF previews')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Swipe to go back, swipe between tabs, and edit your Revs'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Edits, photos, and replies')).toBeInTheDocument();
    expect(screen.getByText('First Torq')).toBeInTheDocument();
    expect(screen.getByText(/20 September 2026/)).toBeInTheDocument();
  });

  it('keeps older releases short until you open them', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Torq 2.0.7' }));

    const note = /Photos that showed in Quitter now load in Torq/;
    const release = (
      await screen.findByText('Edits, photos, and replies')
    ).closest('[data-testid="changelog-release"]') as HTMLElement;
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    fireEvent.click(
      within(release).getByRole('button', { name: 'Show all 3 changes' })
    );
    expect(screen.getByText(note)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it('opens the Torq Standard guide for builders', async () => {
    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: /Torq Standard/ }));
    // Loaded on first open, not with Settings.
    const dialog = await screen.findByRole('dialog', {
      name: /Torq Standard/,
    });
    expect(
      within(dialog).getByRole('button', { name: 'Copy for agents' })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('heading', { name: 'Comments in four steps' })
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close Torq Standard' })
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
  });

  it('groups settings into Look, Home, Notifications, Privacy & safety and a folded More', () => {
    renderSettings();

    expect(
      screen
        .getAllByText(/^(Look|Home|Notifications|Privacy & safety)$/)
        .map((title) => title.textContent)
    ).toEqual(['Look', 'Home', 'Notifications', 'Privacy & safety']);

    const more = screen.getByRole('button', { name: /^More/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Edited posts')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();

    fireEvent.click(more);

    expect(more).toHaveAttribute('aria-expanded', 'true');
    for (const label of [
      'Edited posts',
      'Subscriptions',
      'Hide side panels on scroll',
      'Name switcher on Home',
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(
      screen.getByRole('button', { name: 'Back up now' })
    ).toBeInTheDocument();
  });

  it('can turn alerts off, and their sound goes with them', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Sound'));
    expect(store.get(notificationSoundEnabledAtom)).toBe(false);

    fireEvent.click(screen.getByLabelText('Alerts'));
    expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    // The sound plays only with an alert.
    expect(screen.queryByLabelText('Sound')).toBeNull();
  });

  it('leaves out notifications for posts from people you follow until the viewer asks for them', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Posts from people you follow');

    expect(
      screen.getByText(/Replies and mentions always do/)
    ).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
    expect(store.get(followedPostNotificationsHiddenAtom)).toBe(true);

    fireEvent.click(toggle);

    expect(store.get(followedPostNotificationsHiddenAtom)).toBe(false);
    expect(toggle).toBeChecked();

    // It isn't about alerts only: the Notifications page and Hub use it too.
    fireEvent.click(screen.getByLabelText('Alerts'));
    expect(
      screen.getByLabelText('Posts from people you follow')
    ).toBeInTheDocument();
  });

  it('keeps edit history off until the viewer turns it on', () => {
    const { store } = renderSettings();
    openMore();
    const toggle = screen.getByLabelText('Edited posts');

    expect(toggle).not.toBeChecked();
    expect(store.get(editHistoryEnabledAtom)).toBe(false);

    fireEvent.click(toggle);

    expect(store.get(editHistoryEnabledAtom)).toBe(true);
    expect(toggle).toBeChecked();
  });

  it('shows Revs until the viewer turns them off', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Revs');

    expect(toggle).toBeChecked();
    expect(store.get(revsHiddenAtom)).toBe(false);

    fireEvent.click(toggle);

    expect(store.get(revsHiddenAtom)).toBe(true);
    expect(toggle).not.toBeChecked();
  });

  it('can take just the Rev heads out of the top bar, while Revs are on', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Rev heads in the top bar');
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(store.get(revTopBarAtom)).toBe(false);
    expect(store.get(revsHiddenAtom)).toBe(false);

    // With Revs off altogether, the heads have nothing to say.
    fireEvent.click(screen.getByLabelText('Revs'));
    expect(screen.queryByLabelText('Rev heads in the top bar')).toBeNull();
    expect(screen.queryByLabelText('Offer to share new Revs')).toBeNull();
  });

  it('can take the top bar off Home once only the logo would be in it', () => {
    const { store } = renderSettings();
    // The Rev heads keep their bar.
    expect(screen.queryByLabelText('Top bar on Home')).toBeNull();

    fireEvent.click(screen.getByLabelText('Rev heads in the top bar'));
    const toggle = screen.getByLabelText('Top bar on Home');
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(store.get(homeTopBarAtom)).toBe(false);

    // With Revs off altogether, the bar holds only the logo too.
    fireEvent.click(screen.getByLabelText('Revs'));
    expect(screen.getByLabelText('Top bar on Home')).not.toBeChecked();
  });

  it('keeps subscriptions off until the viewer turns them on', () => {
    const { store } = renderSettings();
    openMore();
    const toggle = screen.getByLabelText('Subscriptions');

    expect(toggle).not.toBeChecked();
    expect(store.get(subscriptionsEnabledAtom)).toBe(false);

    fireEvent.click(toggle);

    expect(store.get(subscriptionsEnabledAtom)).toBe(true);
    expect(toggle).toBeChecked();
  });

  it('can switch to the Hub 3.0 theme', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Hub 3.0 theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_HUB);
    fireEvent.click(screen.getByRole('button', { name: 'Quitter theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_QUITTER);
    fireEvent.click(screen.getByRole('button', { name: 'X theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_X);
    fireEvent.click(screen.getByRole('button', { name: 'White theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_WHITE);
  });

  it('follows Hub for light or dark until one is picked', () => {
    const { store } = renderSettings();
    const choices = screen.getByRole('radiogroup', { name: 'Light or dark' });
    const matchHub = within(choices).getByRole('radio', { name: 'Match Hub' });

    expect(matchHub).toBeChecked();
    expect(store.get(colorModeAtom)).toBe('hub');

    fireEvent.click(within(choices).getByRole('radio', { name: 'Dark' }));
    expect(store.get(colorModeAtom)).toBe('dark');
    expect(within(choices).getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe('"dark"');

    fireEvent.click(within(choices).getByRole('radio', { name: 'Light' }));
    expect(store.get(colorModeAtom)).toBe('light');

    fireEvent.click(matchHub);
    expect(store.get(colorModeAtom)).toBe('hub');
  });

  it('locks light or dark while the White theme is on, and says why', () => {
    renderSettings(undefined, [[uiThemeAtom, UI_THEME_WHITE]]);
    const note = 'The White theme is always light.';

    for (const name of ['Match Hub', 'Dark', 'Light']) {
      expect(screen.getByRole('radio', { name })).toBeDisabled();
    }
    expect(screen.getByText(note)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quitter theme' }));

    expect(screen.getByRole('radio', { name: 'Dark' })).toBeEnabled();
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it('flips a switch from anywhere on its row', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByText('Trending'));
    expect(store.get(trendingEnabledAtom)).toBe(true);

    fireEvent.click(screen.getByText(/Trending hashtags on Home/));
    expect(store.get(trendingEnabledAtom)).toBe(false);

    fireEvent.click(screen.getByText('Alerts'));
    expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
  });

  it('plays the test sound without flipping the sound switch', () => {
    const { store } = renderSettings();
    const testSound = screen.getByRole('button', { name: 'Test sound' });
    const click = createEvent.click(testSound);

    fireEvent(testSound, click);
    expect(testNotificationSound).toHaveBeenCalledTimes(1);
    expect(store.get(notificationSoundEnabledAtom)).toBe(true);
    // Chrome passes a click on it to the row's switch unless it is cancelled.
    expect(click.defaultPrevented).toBe(true);

    fireEvent.keyDown(testSound, { key: 'Enter' });
    expect(testNotificationSound).toHaveBeenCalledTimes(2);
    expect(store.get(notificationSoundEnabledAtom)).toBe(true);
  });

  it('keeps rows with fields and buttons from acting as a switch', () => {
    renderSettings();
    openMore();

    expect(screen.getByText('Trending').closest('label')).not.toBeNull();
    expect(screen.getByText('Hidden words').closest('label')).toBeNull();
    expect(screen.getByText('Hidden users').closest('label')).toBeNull();
    expect(screen.getByText('Light or dark').closest('label')).toBeNull();
    // The backup's switch row is one; its buttons sit outside it.
    expect(
      screen.getByText('Back up settings and bookmarks').closest('label')
    ).not.toBeNull();
    for (const name of ['Back up now', 'Restore']) {
      expect(screen.getByRole('button', { name }).closest('label')).toBeNull();
    }
  });

  it('leaves trending off until it is turned on', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Trending');

    expect(toggle).not.toBeChecked();
    expect(store.get(trendingEnabledAtom)).toBe(false);
    fireEvent.click(toggle);
    expect(store.get(trendingEnabledAtom)).toBe(true);
  });

  it('hides desktop panel settings from the phone layout', () => {
    renderSettings();
    openMore();
    for (const title of [
      'Right panel',
      'Hide side panels on scroll',
      'Name switcher on Home',
    ]) {
      expect(
        screen.getByText(title).closest('[data-desktop-only]')
      ).toHaveAttribute('data-desktop-only', 'true');
    }
    expect(
      screen.getByText('Edited posts').closest('[data-desktop-only]')
    ).toBeNull();
  });

  it('keeps the name switcher in Settings until it is moved to Home', () => {
    const { store } = renderSettings();
    openMore();
    const toggle = screen.getByLabelText('Name switcher on Home');

    expect(toggle).not.toBeChecked();
    expect(screen.getByTestId('name-switcher')).toBeInTheDocument();

    fireEvent.click(toggle);

    expect(store.get(nameSwitcherOnHomeAtom)).toBe(true);
    expect(toggle).toBeChecked();
    expect(screen.queryByTestId('name-switcher')).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(store.get(nameSwitcherOnHomeAtom)).toBe(false);
    expect(screen.getByTestId('name-switcher')).toBeInTheDocument();
  });

  it('keeps the name switcher in Settings on a phone, which has no left panel', () => {
    const restore = phoneMedia(true);
    try {
      renderSettings(undefined, [[nameSwitcherOnHomeAtom, true]]);

      expect(screen.getByTestId('name-switcher')).toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it('can keep the side panels on screen while scrolling', () => {
    const { store } = renderSettings();
    openMore();

    expect(screen.getByLabelText('Hide side panels on scroll')).toBeChecked();
    fireEvent.click(screen.getByLabelText('Hide side panels on scroll'));
    expect(store.get(sidePanelsHideOnScrollAtom)).toBe(false);
  });

  it('can hide notifications from the right panel', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Right panel'));
    expect(store.get(rightPanelNotificationsEnabledAtom)).toBe(false);
  });

  it('can keep nested replies collapsed on a post', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Expand reply threads'));
    expect(store.get(expandNestedRepliesAtom)).toBe(false);
  });

  it('adds hidden words and lists them', () => {
    const { store } = renderSettings();

    fireEvent.change(screen.getByLabelText('Add a word or phrase'), {
      target: { value: 'spam, buy now' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.getByText('spam')).toBeInTheDocument();
    expect(screen.getByText('buy now')).toBeInTheDocument();
    expect(store.get(hiddenWordsAtom)).toEqual(['spam', 'buy now']);
  });

  it('shows a name dropdown and hides the selected user', async () => {
    vi.useFakeTimers();
    const { store } = renderSettings(undefined, [
      [
        followedUsersAtom,
        [
          {
            userName: 'Qortal Justin',
            followIdentifier: 'follow-1',
            timestamp: 1,
          },
        ],
      ],
    ]);

    fireEvent.change(screen.getByLabelText('Add a username'), {
      target: { value: 'Qortal' },
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(
      screen.getByRole('listbox', { name: 'Username suggestions' })
    ).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('option', { name: /Qortal Justin/i }));

    expect(store.get(hiddenUsersAtom)).toEqual(['Qortal Justin']);
    expect(screen.getByLabelText('Add a username')).toHaveValue('');
  });

  it('adds hidden users without using Qortal block', () => {
    const { store } = renderSettings();

    fireEvent.change(screen.getByLabelText('Add a username'), {
      target: { value: '@Qortal Justin, bob' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));

    expect(screen.getByText('Qortal Justin')).toBeInTheDocument();
    expect(screen.getByText('bob')).toBeInTheDocument();
    expect(store.get(hiddenUsersAtom)).toEqual(['Qortal Justin', 'bob']);
  });

  it('opens Blocked users from settings', () => {
    const onBlockedUsers = vi.fn();
    renderSettings(onBlockedUsers);

    fireEvent.click(screen.getByRole('button', { name: 'Blocked users' }));
    expect(onBlockedUsers).toHaveBeenCalled();
  });

  it('offers to back up settings and bookmarks, unless turned off', () => {
    const { store } = renderSettings(undefined, [
      [backupStatusAtom, { state: 'saved', at: SAVED_AT }],
    ]);
    openMore();

    expect(screen.getByTestId('settings-last-save')).toHaveTextContent(
      /^Backed up /
    );
    const auto = screen.getByLabelText('Back up settings and bookmarks');
    expect(auto).toBeChecked();
    expect(createBackupSync).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'alice', auto: true })
    );

    fireEvent.click(auto);

    expect(store.get(qdnBackupEnabledAtom)).toBe(false);
    expect(backupSync.stop).toHaveBeenCalledTimes(1);
    expect(createBackupSync).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'alice', auto: false })
    );
  });

  it("says when the latest changes aren't backed up yet", () => {
    renderSettings(undefined, [
      [backupStatusAtom, { state: 'pending', at: SAVED_AT }],
    ]);
    openMore();

    expect(screen.getByTestId('settings-last-save')).toHaveTextContent(
      "Your latest changes aren't backed up yet"
    );
  });

  it('backs up now, and says so', async () => {
    backupSync.saveNow.mockResolvedValueOnce(true);
    renderSettings(undefined, [
      [backupStatusAtom, { state: 'pending', at: null }],
    ]);
    openMore();

    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));

    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith(
        'Settings and bookmarks backed up'
      );
    });
    expect(backupSync.saveNow).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when a backup is declined in Hub', async () => {
    const { store } = renderSettings(undefined, [
      [backupStatusAtom, { state: 'pending', at: null }],
    ]);
    openMore();
    backupSync.saveNow.mockImplementationOnce(async () => {
      store.set(backupStatusAtom, { state: 'declined', at: null });
      return false;
    });

    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));

    await waitFor(() => {
      expect(screen.getByTestId('settings-last-save')).toHaveTextContent(
        'The last backup was declined'
      );
    });
    expect(showError).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('says so when a backup fails', async () => {
    const { store } = renderSettings(undefined, [
      [backupStatusAtom, { state: 'pending', at: null }],
    ]);
    openMore();
    backupSync.saveNow.mockImplementationOnce(async () => {
      store.set(backupStatusAtom, { state: 'failed', at: null });
      return false;
    });

    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith("Couldn't back up. Try again.");
    });
  });

  it('asks before restoring the backup, then puts it in place', async () => {
    backupSync.restore.mockResolvedValueOnce('restored');
    renderSettings(undefined, [
      [backupStatusAtom, { state: 'saved', at: SAVED_AT }],
    ]);
    openMore();

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Restore your backup?',
    });
    expect(dialog).toHaveTextContent(
      /replaces the settings and bookmarks here\. Light or dark stays as it is\./
    );
    expect(backupSync.restore).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));

    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith(
        'Settings and bookmarks restored'
      );
    });
    expect(backupSync.restore).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when Restore is cancelled', async () => {
    renderSettings(undefined, [
      [backupStatusAtom, { state: 'saved', at: SAVED_AT }],
    ]);
    openMore();

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Restore your backup?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(backupSync.restore).not.toHaveBeenCalled();
  });

  it('says when the name has nothing backed up to restore', async () => {
    backupSync.restore.mockResolvedValueOnce('none');
    renderSettings(undefined, [[backupStatusAtom, { state: 'off', at: null }]]);
    openMore();

    expect(screen.getByTestId('settings-last-save')).toHaveTextContent(
      'Off on this device'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Restore your backup?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith(
        'Nothing is backed up to alice yet'
      );
    });
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('says so when restoring fails', async () => {
    backupSync.restore.mockRejectedValueOnce(new Error('fetch failed'));
    renderSettings(undefined, [
      [backupStatusAtom, { state: 'saved', at: SAVED_AT }],
    ]);
    openMore();

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Restore your backup?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith(
        "Couldn't restore your backup. Try again."
      );
    });
  });

  it('keeps Restore off while nothing is backed up', () => {
    renderSettings(undefined, [[backupStatusAtom, { state: 'none' }]]);
    openMore();

    expect(screen.getByTestId('settings-last-save')).toHaveTextContent(
      'Nothing to back up yet'
    );
    expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Back up now' })).toBeEnabled();
  });

  it('has nothing to back up to until a Qortal name is signed in', () => {
    renderSettings(undefined, [], '');
    openMore();

    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    expect(
      screen.getByText(
        'Sign in with a Qortal name to back up your settings and bookmarks.'
      )
    ).toBeInTheDocument();
    expect(createBackupSync).not.toHaveBeenCalled();
  });
});
