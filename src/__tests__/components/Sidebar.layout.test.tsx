import { describe, it, expect, vi } from 'vitest';
import type { ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

vi.mock('../../components/WhatsHappening', () => ({
  WhatsHappening: () => <div>What's happening</div>,
}));

vi.mock('../../components/NameSwitcher', () => ({
  NameSwitcher: () => null,
}));

import { RightSidebar, Sidebar } from '../../components/Sidebar';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { trendingEnabledAtom } from '../../state/global/settings';
import { notificationsAtom } from '../../state/global/notifications';
import { qortalAvatarUrl } from '../../utils/mentionSearch';

function wrap(
  ui: ReactElement,
  {
    trending = true,
    notifications = [],
  }: {
    trending?: boolean;
    notifications?: Array<Record<string, unknown>>;
  } = {}
) {
  const store = createTestStore([
    [trendingEnabledAtom, trending],
    [notificationsAtom, notifications],
  ]);
  const Wrapper = jotaiWrapper(store);
  return {
    store,
    ...render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>
      </Wrapper>
    ),
  };
}

describe('home layout', () => {
  it('puts Profile under Home and Search under Post on the left', () => {
    wrap(<Sidebar />);

    const home = screen.getByRole('button', { name: 'Home' });
    const profile = screen.getByRole('button', { name: 'Profile' });
    const post = screen.getByRole('button', { name: 'Post' });
    const search = screen.getByRole('button', { name: 'Search' });

    expect(home.compareDocumentPosition(profile)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(post.compareDocumentPosition(search)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );

    const profileAvatar = profile.querySelector('img');
    expect(profileAvatar).toHaveAttribute(
      'src',
      expect.stringContaining(qortalAvatarUrl('alice'))
    );
  });

  it('puts Notifications above What\'s happening on the right', () => {
    wrap(<RightSidebar />);

    const notifications = screen.getByRole('button', { name: 'Notifications' });
    const trends = screen.getByText("What's happening");
    expect(notifications.compareDocumentPosition(trends)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(
      screen.queryByText('Mentions, replies, and new followers')
    ).not.toBeInTheDocument();
  });

  it('opens a notification preview under the button when trending is off', () => {
    const onNavigate = vi.fn();
    wrap(
      <RightSidebar onNavigate={onNavigate} />,
      {
        trending: false,
        notifications: [
          {
            id: 'n1',
            type: 'reply',
            userName: 'bob',
            message: 'replied to your post',
            timestamp: Date.now(),
            unread: true,
            postId: 'post-1',
            postName: 'alice',
          },
        ],
      }
    );

    expect(screen.queryByText("What's happening")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));

    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Notification preview')).toBeInTheDocument();
    expect(screen.getByText('replied to your post')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /see all notifications/i }));
    expect(onNavigate).toHaveBeenCalledWith('notifications');
  });

  it('still opens the full notifications page when trending is on', () => {
    const onNavigate = vi.fn();
    wrap(<RightSidebar onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(onNavigate).toHaveBeenCalledWith('notifications');
    expect(screen.queryByLabelText('Notification preview')).not.toBeInTheDocument();
  });
});
