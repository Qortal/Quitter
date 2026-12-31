import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { NotificationsPage } from '../../components/NotificationsPage';
import { NotificationsPreview } from '../../components/NotificationsPreview';
import {
  notificationsAtom,
  notificationsErrorAtom,
  type Notification,
} from '../../state/global/notifications';
import { subscribeNotificationRefresh } from '../../utils/homeFeedRefresh';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

function renderWith(ui: React.ReactNode, notifications: Notification[]) {
  const store = createStore();
  store.set(notificationsAtom, notifications);
  store.set(notificationsErrorAtom, "Couldn't load notifications");
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>
    </Provider>
  );
}

const reply: Notification = {
  id: 'reply-1',
  type: 'reply',
  userName: 'bob',
  message: 'replied to your post',
  timestamp: Date.now(),
  unread: false,
};

describe('notifications that could not load', () => {
  it('says so with a Retry, not "No notifications yet"', () => {
    const refresh = vi.fn();
    const stop = subscribeNotificationRefresh(refresh);
    renderWith(<NotificationsPage />, []);

    expect(screen.getByText("Couldn't load notifications")).toBeInTheDocument();
    expect(screen.queryByText('No notifications yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });

  it('keeps the list and offers Retry when a refresh fails', () => {
    renderWith(<NotificationsPage />, [reply]);

    expect(screen.getByText(/@?bob/)).toBeInTheDocument();
    expect(
      screen.getByText("Couldn't refresh notifications.")
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('says so in the preview panel too', () => {
    const refresh = vi.fn();
    const stop = subscribeNotificationRefresh(refresh);
    renderWith(<NotificationsPreview onSeeAll={() => {}} />, []);

    expect(screen.getByText("Couldn't load notifications")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });
});
