import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import { GroupsPage } from '../../components/GroupsPage';
import { resolveTorqTheme, UI_THEME_HUB, UI_THEME_WHITE, UI_THEME_X } from '../../styles/theme/theme';

vi.mock('../../components/AddGroupPage', () => ({
  AddGroupPage: () => null,
}));

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: () => null,
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ identifierOperations: null }),
  ResourceListDisplay: () => null,
  showError: vi.fn(),
  checkGroupHasSubscription: vi.fn(),
  useCheckSubscriptionStatus: () => ({
    status: 'no-subscription',
    isSubscribed: false,
    needsPayment: false,
    isOwner: false,
    loading: false,
    refresh: () => {},
  }),
}));

describe('Manage Owned Subscriptions', () => {
  it('opens the Subscriptions app from Manage Subscriptions', () => {
    const qortalRequest = vi.fn();
    vi.stubGlobal('qortalRequest', qortalRequest);
    render(
      <MemoryRouter>
        <ThemeProvider theme={createTheme()}>
          <GroupsPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Manage Owned Subscriptions' })
    );
    fireEvent.click(screen.getByTestId('manage-subscriptions-app'));

    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Subscriptions',
      navigateIfAlreadyOpen: true,
    });
    vi.unstubAllGlobals();
  });

  it('opens the window when arriving from Manage Subs', () => {
    render(
      <MemoryRouter initialEntries={['/groups?manage=owned']}>
        <ThemeProvider theme={createTheme()}>
          <GroupsPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: 'Manage Owned Subscriptions' })
    ).toBeTruthy();
    expect(screen.getByTestId('manage-subscriptions-app')).toBeTruthy();
  });

  it('explains that people join in the Subscriptions app', () => {
    render(
      <MemoryRouter>
        <ThemeProvider theme={createTheme()}>
          <GroupsPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'About Subscriptions' }));

    expect(
      screen.getByText(/People subscribe and join the group in the Subscriptions app/i)
    ).toBeTruthy();
    expect(
      screen.getByText(/Subscribe to a creator in the Subscriptions app/i)
    ).toBeTruthy();
  });

  it('paints the subscription windows with the active theme', () => {
    const hub = render(
      <MemoryRouter initialEntries={['/groups?manage=owned']}>
        <ThemeProvider theme={resolveTorqTheme('light', UI_THEME_HUB)}>
          <GroupsPage />
        </ThemeProvider>
      </MemoryRouter>
    );
    const hubDialog = screen.getByRole('dialog', {
      name: 'Manage Owned Subscriptions',
    });
    expect(getComputedStyle(hubDialog).borderRadius).toBe('12px');
    expect(getComputedStyle(hubDialog).backgroundColor).toBe('rgb(246, 242, 234)');
    hub.unmount();

    const x = render(
      <MemoryRouter initialEntries={['/groups?manage=owned']}>
        <ThemeProvider theme={resolveTorqTheme('dark', UI_THEME_X)}>
          <GroupsPage />
        </ThemeProvider>
      </MemoryRouter>
    );
    const xDialog = screen.getByRole('dialog', {
      name: 'Manage Owned Subscriptions',
    });
    expect(getComputedStyle(xDialog).backgroundColor).toBe('rgb(0, 0, 0)');
    expect(getComputedStyle(xDialog).borderTopColor).toBe('rgb(47, 51, 54)');
    x.unmount();

    render(
      <MemoryRouter>
        <ThemeProvider theme={resolveTorqTheme('light', UI_THEME_WHITE)}>
          <GroupsPage />
        </ThemeProvider>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'About Subscriptions' }));
    const whiteDialog = screen.getByRole('dialog', {
      name: 'How Subscriptions Work',
    });
    expect(getComputedStyle(whiteDialog).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(whiteDialog).borderTopColor).toBe('rgb(230, 230, 230)');
  });
});
