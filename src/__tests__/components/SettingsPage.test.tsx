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

vi.mock('../../utils/settingsQdn', () => ({
  publishSettingsToQdn: vi.fn(),
  fetchSettingsFromQdn: vi.fn(),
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
import {
  fetchSettingsFromQdn,
  publishSettingsToQdn,
} from '../../utils/settingsQdn';
import { testNotificationSound } from '../../utils/notificationSound';

const qortalRequestMock = vi.fn();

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

  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <SettingsPage onBlockedUsers={onBlockedUsers} />
      </ThemeProvider>
    </Wrapper>
  );

  return { store, onBlockedUsers };
}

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
    (global as any).qortalRequest = qortalRequestMock;
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('torq-subscriptions-enabled');
    localStorage.removeItem('torq-edit-history-enabled');
    localStorage.removeItem('torq-name-switcher-on-home');
    localStorage.removeItem(COLOR_MODE_STORAGE_KEY);
    localStorage.removeItem(FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY);
  });

  it('opens the changelog from the version button', () => {
    renderSettings();

    expect(screen.queryByText('First Torq')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Torq 1.7.6' }));
    const dialog = screen.getByRole('dialog', { name: /What's new in Torq/ });
    expect(dialog).toHaveTextContent('You are on Torq 1.7.6');
    expect(screen.getAllByTestId('changelog-release')).toHaveLength(18);
    // The logo is part of the code, with nothing to download or fail.
    screen.getAllByTestId('changelog-release').forEach((release) => {
      expect(release.querySelector('img')?.getAttribute('src')).toMatch(
        /^data:image\/webp;base64,/
      );
    });
    expect(screen.getByText('Revs')).toBeInTheDocument();
    expect(
      screen.getByText('Cards, side panel, and replies')
    ).toBeInTheDocument();
    expect(screen.getByText('Latest · 1.7.6')).toBeInTheDocument();
    // The newest release is open.
    expect(
      screen.getByText(/Everything under your text can now change places/)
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

  it('keeps older releases short until you open them', () => {
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Torq 1.7.6' }));

    const note = /Photos that showed in Quitter now load in Torq/;
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    const release = screen
      .getByText('Edits, photos, and replies')
      .closest('[data-testid="changelog-release"]') as HTMLElement;
    fireEvent.click(
      within(release).getByRole('button', { name: 'Show all 3 changes' })
    );
    expect(screen.getByText(note)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it('can turn notification alerts and sound off', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Toggle notification alerts'));
    fireEvent.click(screen.getByLabelText('Toggle notification sound'));

    expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    expect(store.get(notificationSoundEnabledAtom)).toBe(false);
  });

  it('hides notifications for posts from people you follow until the viewer shows them', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText(
      'Toggle hide posts from people you follow'
    );

    expect(
      screen.getByText('Hide posts from people you follow')
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Replies to your posts and mentions still notify you/)
    ).toBeInTheDocument();
    expect(toggle).toBeChecked();
    expect(store.get(followedPostNotificationsHiddenAtom)).toBe(true);

    fireEvent.click(toggle);

    expect(store.get(followedPostNotificationsHiddenAtom)).toBe(false);
    expect(toggle).not.toBeChecked();
  });

  it('keeps edit history off until the viewer turns it on', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Toggle edit history');

    expect(toggle).not.toBeChecked();
    expect(store.get(editHistoryEnabledAtom)).toBe(false);

    fireEvent.click(toggle);

    expect(store.get(editHistoryEnabledAtom)).toBe(true);
    expect(toggle).toBeChecked();
  });

  it('keeps Revs in the top bar until the viewer hides them', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Toggle hide Revs');

    expect(screen.getByText('Hide Revs')).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
    expect(store.get(revsHiddenAtom)).toBe(false);

    fireEvent.click(toggle);

    expect(store.get(revsHiddenAtom)).toBe(true);
    expect(toggle).toBeChecked();
  });

  it('keeps subscriptions off until the viewer turns them on', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Toggle subscriptions');

    expect(toggle).not.toBeChecked();
    expect(store.get(subscriptionsEnabledAtom)).toBe(false);

    fireEvent.click(toggle);

    expect(store.get(subscriptionsEnabledAtom)).toBe(true);
    expect(toggle).toBeChecked();
  });

  it('can switch to the Hub 3.0 Theme', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Hub 3.0 Theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_HUB);
    fireEvent.click(screen.getByRole('button', { name: 'Quitter Theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_QUITTER);
    fireEvent.click(screen.getByRole('button', { name: 'X Theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_X);
    fireEvent.click(screen.getByRole('button', { name: 'White Theme' }));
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

  it('locks light or dark while the White Theme is on, and says why', () => {
    renderSettings(undefined, [[uiThemeAtom, UI_THEME_WHITE]]);
    const note = 'The White Theme is always light.';

    for (const name of ['Match Hub', 'Dark', 'Light']) {
      expect(screen.getByRole('radio', { name })).toBeDisabled();
    }
    expect(screen.getByText(note)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quitter Theme' }));

    expect(screen.getByRole('radio', { name: 'Dark' })).toBeEnabled();
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it('keeps light or dark on this device when settings go to or come from QDN', async () => {
    vi.mocked(publishSettingsToQdn).mockResolvedValueOnce('SETTINGS_HASH');
    vi.mocked(fetchSettingsFromQdn).mockResolvedValueOnce({
      version: 1,
      uiTheme: UI_THEME_HUB,
      trendingEnabled: false,
      expandNestedReplies: true,
      sidePanelsHideOnScroll: true,
      nameSwitcherOnHome: false,
      rightPanelNotificationsEnabled: true,
      notificationAlerts: true,
      notificationSound: true,
      followedPostNotificationsHidden: true,
      subscriptionsEnabled: false,
      editHistoryEnabled: false,
      revsHidden: false,
      hiddenWords: [],
      hiddenUsers: [],
      updatedAt: 99,
    });
    const { store } = renderSettings(undefined, [[colorModeAtom, 'light']]);

    fireEvent.click(
      screen.getByRole('button', { name: 'Save Settings to QDN' })
    );
    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith('Settings saved to QDN');
    });
    expect(vi.mocked(publishSettingsToQdn).mock.calls[0][1]).not.toHaveProperty(
      'colorMode'
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Fetch Settings from QDN' })
    );
    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith('Settings restored from QDN');
    });
    expect(store.get(colorModeAtom)).toBe('light');
  });

  it('flips a switch from anywhere on its row', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByText('Trending'));
    expect(store.get(trendingEnabledAtom)).toBe(true);

    fireEvent.click(screen.getByText(/Show trending hashtags/));
    expect(store.get(trendingEnabledAtom)).toBe(false);

    fireEvent.click(screen.getByText('Notification Alerts'));
    expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
  });

  it('plays the test sound without flipping the sound switch', () => {
    const { store } = renderSettings();
    const testSound = screen.getByRole('button', { name: '(test sound)' });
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

    expect(screen.getByText('Trending').closest('label')).not.toBeNull();
    expect(screen.getByText('Hidden words').closest('label')).toBeNull();
    expect(screen.getByText('Hidden users').closest('label')).toBeNull();
    expect(screen.getByText('Light or dark').closest('label')).toBeNull();
  });

  it('leaves trending off until it is turned on', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Toggle trending');

    expect(toggle).not.toBeChecked();
    expect(store.get(trendingEnabledAtom)).toBe(false);
    fireEvent.click(toggle);
    expect(store.get(trendingEnabledAtom)).toBe(true);
  });

  it('hides desktop panel settings from the phone layout', () => {
    renderSettings();
    expect(screen.getByText('Layout').closest('section')).toHaveAttribute(
      'data-desktop-only',
      'true'
    );
    expect(
      screen
        .getByText('Right panel notifications')
        .closest('[data-desktop-only]')
    ).toHaveAttribute('data-desktop-only', 'true');
    expect(
      screen.getByText('Name switcher on Home').closest('[data-desktop-only]')
    ).toHaveAttribute('data-desktop-only', 'true');
  });

  it('keeps the name switcher in Settings until it is moved to Home', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Toggle name switcher on Home');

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

    expect(
      screen.getByLabelText('Toggle hide side panels on scroll')
    ).toBeChecked();
    fireEvent.click(screen.getByLabelText('Toggle hide side panels on scroll'));
    expect(store.get(sidePanelsHideOnScrollAtom)).toBe(false);
  });

  it('can hide notifications from the right panel', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Toggle right panel notifications'));
    expect(store.get(rightPanelNotificationsEnabledAtom)).toBe(false);
  });

  it('can keep nested replies collapsed on a post', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Toggle expand reply threads'));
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

  it('opens Blocked Users from settings', () => {
    const onBlockedUsers = vi.fn();
    renderSettings(onBlockedUsers);

    fireEvent.click(screen.getByRole('button', { name: 'Blocked Users' }));
    expect(onBlockedUsers).toHaveBeenCalled();
  });

  it('saves the current settings to QDN for this account', async () => {
    vi.mocked(publishSettingsToQdn).mockResolvedValueOnce('SETTINGS_HASH');
    const { store } = renderSettings(undefined, [
      [hiddenWordsAtom, ['spam']],
      [hiddenUsersAtom, ['bob']],
      [trendingEnabledAtom, false],
    ]);

    fireEvent.click(
      screen.getByRole('button', { name: 'Save Settings to QDN' })
    );

    await waitFor(() => {
      expect(publishSettingsToQdn).toHaveBeenCalledWith(
        'alice',
        expect.objectContaining({
          uiTheme: UI_THEME_QUITTER,
          trendingEnabled: false,
          hiddenWords: ['spam'],
          hiddenUsers: ['bob'],
          nameSwitcherOnHome: false,
          notificationAlerts: true,
          notificationSound: true,
          followedPostNotificationsHidden: true,
        }),
        expect.objectContaining({ hashString: expect.any(Function) })
      );
      expect(showSuccess).toHaveBeenCalledWith('Settings saved to QDN');
    });
    expect(store.get(hiddenWordsAtom)).toEqual(['spam']);
  });

  it('fetches saved settings from QDN and applies them', async () => {
    vi.mocked(fetchSettingsFromQdn).mockResolvedValueOnce({
      version: 1,
      uiTheme: UI_THEME_HUB,
      trendingEnabled: false,
      expandNestedReplies: false,
      sidePanelsHideOnScroll: false,
      nameSwitcherOnHome: true,
      rightPanelNotificationsEnabled: false,
      notificationAlerts: false,
      notificationSound: false,
      followedPostNotificationsHidden: false,
      subscriptionsEnabled: true,
      editHistoryEnabled: false,
      revsHidden: true,
      hiddenWords: ['scam'],
      hiddenUsers: ['carol'],
      updatedAt: 99,
    });
    const { store } = renderSettings();

    fireEvent.click(
      screen.getByRole('button', { name: 'Fetch Settings from QDN' })
    );

    await waitFor(() => {
      expect(fetchSettingsFromQdn).toHaveBeenCalledWith(
        'alice',
        expect.objectContaining({ hashString: expect.any(Function) })
      );
      expect(showSuccess).toHaveBeenCalledWith('Settings restored from QDN');
    });

    expect(store.get(uiThemeAtom)).toBe(UI_THEME_HUB);
    expect(store.get(trendingEnabledAtom)).toBe(false);
    expect(store.get(expandNestedRepliesAtom)).toBe(false);
    expect(store.get(subscriptionsEnabledAtom)).toBe(true);
    expect(store.get(revsHiddenAtom)).toBe(true);
    expect(store.get(sidePanelsHideOnScrollAtom)).toBe(false);
    expect(store.get(nameSwitcherOnHomeAtom)).toBe(true);
    expect(store.get(rightPanelNotificationsEnabledAtom)).toBe(false);
    expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    expect(store.get(notificationSoundEnabledAtom)).toBe(false);
    expect(store.get(followedPostNotificationsHiddenAtom)).toBe(false);
    expect(store.get(hiddenWordsAtom)).toEqual(['scam']);
    expect(store.get(hiddenUsersAtom)).toEqual(['carol']);
    expect(screen.getByText('scam')).toBeInTheDocument();
    expect(screen.getByText('carol')).toBeInTheDocument();
  });

  it('tells the user when this account has no saved settings yet', async () => {
    vi.mocked(fetchSettingsFromQdn).mockResolvedValueOnce(null);
    renderSettings();

    fireEvent.click(
      screen.getByRole('button', { name: 'Fetch Settings from QDN' })
    );

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith(
        'No settings saved on QDN for this account yet'
      );
    });
  });

  it('disables QDN sync until a Qortal name is signed in', () => {
    renderSettings(undefined, [], '');

    expect(
      screen.getByRole('button', { name: 'Save Settings to QDN' })
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Fetch Settings from QDN' })
    ).toBeDisabled();
    expect(
      screen.getByText('Sign in with a Qortal name to sync settings.')
    ).toBeInTheDocument();
  });
});
