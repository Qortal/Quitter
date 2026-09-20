import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
}));

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { SettingsPage } from '../../components/SettingsPage';
import {
  hiddenUsersAtom,
  hiddenWordsAtom,
  trendingEnabledAtom,
  uiThemeAtom,
  UI_THEME_HUB,
  UI_THEME_QUITTER,
} from '../../state/global/settings';
import { isPublicNodeAtom } from '../../state/global/system';
import {
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
} from '../../state/global/notifications';
import { followedUsersAtom } from '../../state/global/follows';

const qortalRequestMock = vi.fn();

function renderSettings(
  onBlockedUsers = vi.fn(),
  seeds: Array<[any, unknown]> = []
) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
  );
  const store = createTestStore([
    [trendingEnabledAtom, true],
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
  });

  it('can turn notification alerts and sound off', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Toggle notification alerts'));
    fireEvent.click(screen.getByLabelText('Toggle notification sound'));

    expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    expect(store.get(notificationSoundEnabledAtom)).toBe(false);
  });

  it('can switch to the Hub 3.0 Theme', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Hub 3.0 Theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_HUB);
    fireEvent.click(screen.getByRole('button', { name: 'Quitter Theme' }));
    expect(store.get(uiThemeAtom)).toBe(UI_THEME_QUITTER);
  });

  it('can turn trending off', () => {
    const { store } = renderSettings();

    fireEvent.click(screen.getByLabelText('Toggle trending'));
    expect(store.get(trendingEnabledAtom)).toBe(false);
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
});
