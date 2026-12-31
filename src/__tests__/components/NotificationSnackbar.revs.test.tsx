import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { NotificationSnackbar } from '../../components/NotificationSnackbar';
import { createStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  notificationSoundEnabledAtom,
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

function renderSnackbar(notification: Notification) {
  const store = createStore();
  store.set(notificationsAtom, [notification]);
  store.set(notificationSoundEnabledAtom, false);
  const Wrapper = jotaiWrapper(store);

  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NotificationSnackbar />
      </ThemeProvider>
    </Wrapper>
  );
}

it('announces a Rev mention like a post mention', async () => {
  renderSnackbar({
    id: 'rev-mention-REV_1',
    type: 'rev-mention',
    userName: 'bob',
    message: 'mentioned you in a Rev',
    timestamp: Date.now(),
    unread: true,
    revName: 'bob',
    revIdentifier: 'REV_1',
  });

  expect(await screen.findByText('New mention')).toBeInTheDocument();
  expect(screen.getByTestId('notification-card')).toHaveTextContent(
    '@bob mentioned you in a Rev'
  );
  expect(screen.getByTestId('AlternateEmailIcon')).toBeInTheDocument();
});

it('announces a reply to your Rev like a reply to your post', async () => {
  renderSnackbar({
    id: 'rev-reply-REV_REPLY_1',
    type: 'rev-reply',
    userName: 'bob',
    message: 'replied to your Rev',
    timestamp: Date.now(),
    unread: true,
    revName: 'alice',
    revIdentifier: 'REV_1',
  });

  expect(await screen.findByText('New reply')).toBeInTheDocument();
  expect(screen.getByTestId('notification-card')).toHaveTextContent(
    '@bob replied to your Rev'
  );
  expect(screen.getByTestId('ReplyIcon')).toBeInTheDocument();
});
