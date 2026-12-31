import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { NotificationsPage } from '../../components/NotificationsPage';
import {
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

function renderPage(notifications: Notification[]) {
  const store = createStore();
  store.set(notificationsAtom, notifications);
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <NotificationsPage />
      </ThemeProvider>
    </Provider>
  );
}

const note = (type: Notification['type'], userName: string): Notification => ({
  id: `${type}-${userName}`,
  type,
  userName,
  message: type === 'unfollow' ? 'unfollowed you' : 'started following you',
  timestamp: Date.now(),
  unread: false,
});

describe('NotificationsPage Unfollowed tab', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps follows and unfollows on tabs of their own, and both in All', async () => {
    renderPage([note('follower', 'bob'), note('unfollow', 'joe')]);
    const user = userEvent.setup();
    expect(screen.getByText(/@?bob/)).toBeInTheDocument();
    expect(screen.getByText(/@?joe/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Unfollowed' }));
    expect(screen.getByText(/@?joe/)).toBeInTheDocument();
    expect(screen.queryByText(/@?bob/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Followers/ }));
    expect(screen.getByText(/@?bob/)).toBeInTheDocument();
    expect(screen.queryByText(/@?joe/)).not.toBeInTheDocument();
  });

  it('says what the tab is for while it is empty', async () => {
    renderPage([note('follower', 'bob')]);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Unfollowed' }));

    expect(
      screen.getByText("When someone unfollows you, you'll see it here.")
    ).toBeInTheDocument();
  });

  it('sits right after Followers', () => {
    renderPage([]);
    const labels = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('value'))
      .filter(Boolean);
    expect(labels.slice(0, 3)).toEqual(['all', 'followers', 'unfollowed']);
  });
});
