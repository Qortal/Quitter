import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { resolveTorqTheme, UI_THEME_HUB } from '../../styles/theme/theme';
import { createStore, Provider } from 'jotai';

type StatusSnapshot = {
  status: string;
  isSubscribed: boolean;
  needsPayment: boolean;
  isOwner: boolean;
  loading?: boolean;
};

const { checkGroupHasSubscription, identifierOperations, statusForGroup, refreshStatus } =
  vi.hoisted(() => ({
    checkGroupHasSubscription: vi.fn(),
    identifierOperations: { hashString: vi.fn() },
    refreshStatus: vi.fn(),
    statusForGroup: {
      current: (_groupId: number): StatusSnapshot => ({
        status: 'not-subscribed',
        isSubscribed: false,
        needsPayment: false,
        isOwner: false,
      }),
    },
  }));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: { name: 'viewer', address: 'Qviewer' },
    identifierOperations,
    lists: {},
  }),
  checkGroupHasSubscription: (...args: unknown[]) =>
    checkGroupHasSubscription(...args),
  showError: vi.fn(),
  useCheckSubscriptionStatus: ({ groupId }: { groupId: number | null }) => {
    const snapshot = statusForGroup.current(groupId ?? 0);
    return {
      ...snapshot,
      isMember: snapshot.isSubscribed,
      hasPaymentRecord: snapshot.isSubscribed,
      hasSubscriptionEnabled: true,
      loading: snapshot.loading ?? false,
      error: null,
      refresh: refreshStatus,
    };
  },
}));

import { ProfileSubscribeButtons } from '../../components/ProfileSubscribeButtons';
import { subscriptionsEnabledAtom } from '../../state/global/settings';
import {
  lastSubscriptionButtonState,
  rememberSubscriptionButtonState,
  resetProfileSubscriptionCache,
} from '../../utils/profileSubscriptions';

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="profile-location">
      {location.pathname}
      {location.search}
    </div>
  );
}

function renderButtons(enabled: boolean, groupIds?: number[]) {
  const store = createStore();
  store.set(subscriptionsEnabledAtom, enabled);
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/user/Simon%20James']}>
        <ThemeProvider theme={resolveTorqTheme('dark', UI_THEME_HUB)}>
          <ProfileSubscribeButtons userName="Simon James" groupIds={groupIds} />
          <LocationProbe />
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );
}

describe('ProfileSubscribeButtons', () => {
  beforeEach(() => {
    refreshStatus.mockReset();
    statusForGroup.current = () => ({
      status: 'not-subscribed',
      isSubscribed: false,
      needsPayment: false,
      isOwner: false,
    });
    checkGroupHasSubscription.mockReset();
    resetProfileSubscriptionCache();
    checkGroupHasSubscription.mockImplementation(async (groupId: number) => {
      if (groupId === 7) return { exists: true, groupId: 7, title: 'Mansion' };
      if (groupId === 8) return { exists: true, groupId: 8, title: 'Garden' };
      return { exists: false };
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/names/Simon%20James') {
          return { ok: true, json: async () => ({ name: 'Simon James', owner: 'Qsimon' }) };
        }
        if (url === '/names/primary/Qsimon') {
          return { ok: true, json: async () => ({ name: 'Simon James' }) };
        }
        if (url === '/groups/owner/Qsimon') {
          return {
            ok: true,
            json: async () => [{ groupId: 7, groupName: 'Mansion', isOpen: false }],
          };
        }
        return { ok: false, json: async () => ({}) };
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem('torq-subscriptions-enabled');
  });

  it('shows Subscribe when this viewer has subscriptions turned off', async () => {
    renderButtons(false, [7]);

    const button = await screen.findByTestId('profile-subscribe-7');
    expect(button).toHaveTextContent('Subscribe');
    const style = window.getComputedStyle(button);
    expect(style.color).toBe('rgb(62, 34, 0)');
    expect(style.backgroundImage).toContain('linear-gradient');
    expect(style.backgroundImage.toLowerCase()).toContain('rgb(255, 152, 0)');
    expect(style.backgroundImage).not.toContain('143, 184, 243');
    expect(checkGroupHasSubscription).toHaveBeenCalled();
  });

  it('opens the Subscriptions app for a profile that has a subscription', async () => {
    const qortalRequest = vi.fn();
    vi.stubGlobal('qortalRequest', qortalRequest);
    renderButtons(true, [7]);

    const button = await screen.findByTestId('profile-subscribe-7');
    expect(button).toHaveTextContent('Subscribe');
    fireEvent.click(button);

    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Subscriptions/subscription/subscription-7',
      navigateIfAlreadyOpen: true,
    });
  });

  it('renames the owner action to Manage Subs', async () => {
    statusForGroup.current = () => ({
      status: 'owner',
      isSubscribed: true,
      needsPayment: false,
      isOwner: true,
    });
    renderButtons(true, [7]);

    const button = await screen.findByRole('button', { name: 'Manage Subs' });
    expect(button).toHaveTextContent('Manage Subs');
    expect(button).toHaveAttribute('data-state', 'owner');
    expect(screen.queryByRole('button', { name: 'Owner' })).not.toBeInTheDocument();
  });

  it('opens Manage Owned Subscriptions in Torq for the owner', async () => {
    const qortalRequest = vi.fn();
    vi.stubGlobal('qortalRequest', qortalRequest);
    statusForGroup.current = () => ({
      status: 'owner',
      isSubscribed: true,
      needsPayment: false,
      isOwner: true,
    });
    renderButtons(true, [7]);

    fireEvent.click(await screen.findByRole('button', { name: 'Manage Subs' }));

    expect(screen.getByTestId('profile-location')).toHaveTextContent(
      '/groups?manage=owned'
    );
    expect(qortalRequest).not.toHaveBeenCalled();
  });

  it('turns green and says Subscribed after the viewer joins', async () => {
    statusForGroup.current = () => ({
      status: 'subscribed-paid',
      isSubscribed: true,
      needsPayment: false,
      isOwner: false,
    });
    renderButtons(true, [7]);

    const button = await screen.findByRole('button', { name: 'Subscribed' });
    expect(button).toHaveTextContent('Subscribed');
    expect(button).toHaveAttribute('data-state', 'subscribed');
    const style = window.getComputedStyle(button);
    expect(style.color).toBe('rgb(247, 255, 249)');
    expect(style.backgroundImage.toLowerCase()).toContain('rgb(52, 184, 106)');
  });

  it('opens another private subscription from the dropdown', async () => {
    const qortalRequest = vi.fn();
    vi.stubGlobal('qortalRequest', qortalRequest);
    statusForGroup.current = (groupId) =>
      groupId === 8
        ? {
            status: 'subscribed-paid',
            isSubscribed: true,
            needsPayment: false,
            isOwner: false,
          }
        : {
            status: 'not-subscribed',
            isSubscribed: false,
            needsPayment: false,
            isOwner: false,
          };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/names/Simon%20James') {
          return { ok: true, json: async () => ({ name: 'Simon James', owner: 'Qsimon' }) };
        }
        if (url === '/names/primary/Qsimon') {
          return { ok: true, json: async () => ({ name: 'Simon James' }) };
        }
        if (url === '/groups/owner/Qsimon') {
          return {
            ok: true,
            json: async () => [
              { groupId: 7, groupName: 'Mansion', isOpen: false },
              { groupId: 8, groupName: 'Garden', isOpen: false },
            ],
          };
        }
        return { ok: false, json: async () => ({}) };
      })
    );
    renderButtons(true, [7]);

    expect(await screen.findByTestId('profile-subscribe-7')).toHaveTextContent(
      'Subscribe'
    );
    fireEvent.click(screen.getByTestId('profile-subscribe-menu'));
    fireEvent.click(await screen.findByTestId('profile-subscribe-option-8'));

    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Subscriptions/subscription/subscription-8',
      navigateIfAlreadyOpen: true,
    });
    const selected = await screen.findByTestId('profile-subscribe-8');
    expect(selected).toHaveTextContent('Subscribed');
    expect(selected).toHaveAttribute('data-state', 'subscribed');
  });

  it('shows the button from the last visit before the checks finish', () => {
    localStorage.setItem(
      'torq-profile-subscriptions-v1',
      JSON.stringify({
        'Simon James': {
          subscriptions: [{ groupId: 7, title: 'Mansion' }],
          subscriberCount: 3,
          at: Date.now(),
        },
      })
    );
    checkGroupHasSubscription.mockImplementation(() => new Promise(() => {}));

    renderButtons(true, [7]);

    expect(screen.getByTestId('profile-subscribe-7')).toHaveTextContent(
      'Subscribe'
    );
  });

  it('says what it said last time until the check answers', async () => {
    rememberSubscriptionButtonState('Qviewer:viewer', 7, 'owner');
    // What the hook says before its first check has started.
    statusForGroup.current = () => ({
      status: 'no-subscription',
      isSubscribed: false,
      needsPayment: false,
      isOwner: false,
    });

    renderButtons(true, [7]);

    const button = await screen.findByTestId('profile-subscribe-7');
    expect(button).toHaveTextContent('Manage Subs');
    expect(button).toHaveAttribute('data-state', 'owner');
    expect(lastSubscriptionButtonState('Qviewer:viewer', 7)).toBe('owner');
  });

  it('keeps its label while a check runs again', async () => {
    rememberSubscriptionButtonState('Qviewer:viewer', 7, 'subscribed');
    statusForGroup.current = () => ({
      status: 'no-subscription',
      isSubscribed: false,
      needsPayment: false,
      isOwner: false,
      loading: true,
    });

    renderButtons(true, [7]);

    expect(await screen.findByTestId('profile-subscribe-7')).toHaveTextContent(
      'Subscribed'
    );
  });

  it('remembers what it said for the next visit', async () => {
    statusForGroup.current = () => ({
      status: 'owner',
      isSubscribed: false,
      needsPayment: false,
      isOwner: true,
    });

    renderButtons(true, [7]);

    await screen.findByRole('button', { name: 'Manage Subs' });
    expect(lastSubscriptionButtonState('Qviewer:viewer', 7)).toBe('owner');
  });

  it('hides the button when the group has no subscription', async () => {
    checkGroupHasSubscription.mockResolvedValue({ exists: false });
    renderButtons(true, [7]);
    await waitFor(() => expect(checkGroupHasSubscription).toHaveBeenCalled());
    expect(screen.queryByTestId('profile-subscribe-7')).not.toBeInTheDocument();
  });
});
