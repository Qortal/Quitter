import { describe, it, expect, vi } from 'vitest';
import type { ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
  useResourceStatus: () => ({
    status: 'SEARCHING',
    percentLoaded: 0,
    isReady: false,
  }),
  VideoPlayer: () => null,
}));

vi.mock('../../components/WhatsHappening', () => ({
  WhatsHappening: () => <div>What's happening</div>,
}));

vi.mock('../../components/NameSwitcher', () => ({
  NameSwitcher: () => <div data-testid="name-switcher" />,
}));

import { RightSidebar, Sidebar } from '../../components/Sidebar';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  nameSwitcherOnHomeAtom,
  rightPanelNotificationsEnabledAtom,
  trendingEnabledAtom,
} from '../../state/global/settings';
import { notificationsAtom } from '../../state/global/notifications';
import { backgroundVideosAtom } from '../../state/global/backgroundVideos';
import type { BackgroundVideo } from '../../utils/backgroundVideos';
import { qortalAvatarUrl } from '../../utils/mentionSearch';

function wrap(
  ui: ReactElement,
  {
    trending = true,
    rightPanelNotifications = true,
    nameSwitcherOnHome = false,
    notifications = [],
    videos = [],
  }: {
    trending?: boolean;
    rightPanelNotifications?: boolean;
    nameSwitcherOnHome?: boolean;
    notifications?: Array<Record<string, unknown>>;
    videos?: BackgroundVideo[];
  } = {}
) {
  const store = createTestStore([
    [trendingEnabledAtom, trending],
    [rightPanelNotificationsEnabledAtom, rightPanelNotifications],
    [nameSwitcherOnHomeAtom, nameSwitcherOnHome],
    [notificationsAtom, notifications],
    [backgroundVideosAtom, videos],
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

describe('home layout', () => {
  it('puts Profile under Home and Discover under Post on the left', () => {
    wrap(<Sidebar />);

    const home = screen.getByRole('button', { name: 'Home' });
    const profile = screen.getByRole('button', { name: 'Profile' });
    const post = screen.getByRole('button', { name: 'Post' });
    const search = screen.getByRole('button', { name: 'Discover' });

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

  it('leaves the name switcher off the left panel by default', () => {
    wrap(<Sidebar />);

    expect(screen.queryByTestId('name-switcher')).not.toBeInTheDocument();
  });

  it('puts the name switcher at the bottom of the left panel when it is on Home', () => {
    wrap(<Sidebar />, { nameSwitcherOnHome: true });

    const search = screen.getByRole('button', { name: 'Discover' });
    const switcher = screen.getByTestId('name-switcher');
    expect(search.compareDocumentPosition(switcher)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(switcher.parentElement?.lastElementChild).toBe(switcher);
  });

  it('leaves the name switcher out of the hidden left panel on a phone', () => {
    const restore = phoneMedia(true);
    try {
      wrap(<Sidebar />, { nameSwitcherOnHome: true });

      expect(screen.queryByTestId('name-switcher')).not.toBeInTheDocument();
    } finally {
      restore();
    }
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

  it('moves notifications onto the Profile button when the right panel card is hidden', () => {
    const onNavigate = vi.fn();
    wrap(<Sidebar onNavigate={onNavigate} />, {
      rightPanelNotifications: false,
    });

    expect(screen.getByTestId('profile-notifications')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('profile-notifications'));
    expect(onNavigate).toHaveBeenCalledWith('notifications');
    fireEvent.click(screen.getByRole('button', { name: 'Profile' }));
    expect(onNavigate).toHaveBeenCalledWith('profile');
  });

  it('hides the right-panel notifications card when that setting is off', () => {
    wrap(<RightSidebar />, { rightPanelNotifications: false });

    expect(
      screen.queryByRole('button', { name: 'Notifications' })
    ).not.toBeInTheDocument();
    expect(screen.getByText("What's happening")).toBeInTheDocument();
  });

  it('renders nothing in the right sidebar when notifications and trending are both hidden', () => {
    wrap(<RightSidebar />, {
      trending: false,
      rightPanelNotifications: false,
    });

    expect(screen.queryByText("What's happening")).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Notifications' })
    ).not.toBeInTheDocument();
  });

  it('leaves the column to the pinned video stack when the other cards are hidden', () => {
    const { container } = wrap(<RightSidebar />, {
      trending: false,
      rightPanelNotifications: false,
      videos: [
        {
          id: 'VIDEO:alice:sunset',
          name: 'alice',
          service: 'VIDEO',
          identifier: 'sunset',
          title: 'Sunset',
          status: 'DOWNLOADING',
          percent: 10,
          addedAt: 1,
        },
      ],
    });

    expect(container).toBeEmptyDOMElement();
  });
});
