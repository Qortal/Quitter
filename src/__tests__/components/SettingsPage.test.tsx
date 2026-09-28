import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

import { showError, showSuccess, useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { SettingsPage } from '../../components/SettingsPage';
import {
  expandNestedRepliesAtom,
  hiddenUsersAtom,
  hiddenWordsAtom,
  nameSwitcherOnHomeAtom,
  rightPanelNotificationsEnabledAtom,
  sidePanelsHideOnScrollAtom,
  subscriptionsEnabledAtom,
  editHistoryEnabledAtom,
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
  });

  it('opens the changelog from the version button', () => {
    renderSettings();

    expect(screen.queryByText('First Torq')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Torq 1.2.0' }));
    const dialog = screen.getByRole('dialog', { name: /What's new in Torq/ });
    expect(dialog).toHaveTextContent('You are on Torq 1.2.0');
    expect(screen.getAllByTestId('changelog-release')).toHaveLength(4);
    expect(
      screen.getByText('Cards, side panel, and replies')
    ).toBeInTheDocument();
    expect(screen.getByText('Latest · 1.2.0')).toBeInTheDocument();
    // The newest release is open, grouped under headings.
    expect(screen.getByText('Side panel')).toBeInTheDocument();
    expect(screen.getByText('Edits, photos, and replies')).toBeInTheDocument();
    expect(screen.getByText('First Torq')).toBeInTheDocument();
    expect(screen.getByText(/20 September 2026/)).toBeInTheDocument();
  });

  it('keeps older releases short until you open them', () => {
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Torq 1.2.0' }));

    const note = /Photos that showed in Quitter now load in Torq/;
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    const [older] = screen.getAllByRole('button', {
      name: 'Show all 3 changes',
    });
    fireEvent.click(older);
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

  it('keeps edit history off until the viewer turns it on', () => {
    const { store } = renderSettings();
    const toggle = screen.getByLabelText('Toggle edit history');

    expect(toggle).not.toBeChecked();
    expect(store.get(editHistoryEnabledAtom)).toBe(false);

    fireEvent.click(toggle);

    expect(store.get(editHistoryEnabledAtom)).toBe(true);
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
      screen.getByText('Right panel notifications').closest('[data-desktop-only]')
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

    expect(screen.getByLabelText('Toggle hide side panels on scroll')).toBeChecked();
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
    fireEvent.mouseDown(
      screen.getByRole('option', { name: /Qortal Justin/i })
    );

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

    fireEvent.click(screen.getByRole('button', { name: 'Save Settings to QDN' }));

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
      subscriptionsEnabled: true,
      editHistoryEnabled: false,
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
    expect(store.get(sidePanelsHideOnScrollAtom)).toBe(false);
    expect(store.get(nameSwitcherOnHomeAtom)).toBe(true);
    expect(store.get(rightPanelNotificationsEnabledAtom)).toBe(false);
    expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    expect(store.get(notificationSoundEnabledAtom)).toBe(false);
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
