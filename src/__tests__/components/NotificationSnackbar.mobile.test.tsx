import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { NotificationSnackbar } from '../../components/NotificationSnackbar';
import { MobileNavigation } from '../../components/MobileNavigation';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  notificationSoundEnabledAtom,
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';
import { followedPostNotificationsHiddenAtom } from '../../state/global/settings';
import { readSeenNotifications } from '../../utils/notificationTimestamp';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

vi.mock('../../components/NameSwitcher', () => ({
  NameSwitcher: () => null,
}));

const theme = createTheme();
const originalMatchMedia = window.matchMedia;
const originalAnimate = HTMLElement.prototype.animate;

function rect(
  left: number,
  top: number,
  width: number,
  height: number
): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON() {
      return {};
    },
  } as DOMRect;
}

function phoneMatchMedia(query: string) {
  return {
    matches: query.includes('1000px'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  };
}

function wrap(ui: ReactNode, notes?: Notification[]) {
  const note: Notification = {
    id: 'reply-1',
    type: 'reply',
    userName: 'Mugician',
    message: 'unread again',
    timestamp: Date.now(),
    unread: true,
  };
  const Wrapper = jotaiWrapper(
    createTestStore([
      [notificationsAtom, notes ?? [note]],
      [notificationSoundEnabledAtom, false],
      // Posts from people you follow are shown here, so their cards can be tested.
      [followedPostNotificationsHiddenAtom, false],
    ])
  );
  return render(
    <Wrapper>
      <ThemeProvider theme={theme}>{ui}</ThemeProvider>
    </Wrapper>
  );
}

it('opens the desktop notification without crashing', async () => {
  wrap(<NotificationSnackbar />);
  expect(await screen.findByText('New reply')).toBeInTheDocument();
  expect(screen.getByTestId('notification-card')).toHaveTextContent(
    '@Mugician unread again'
  );
  expect(screen.getByRole('timer')).toHaveAccessibleName(
    /Hides in \d+ seconds/
  );
});

describe('mobile notification arrival', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    HTMLElement.prototype.animate = originalAnimate;
  });

  it('rests at the lower left, then flies into the notification bell', async () => {
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    const animate = vi.fn<(frames: Keyframe[], options?: object) => object>(
      () => ({ finished: Promise.resolve(), cancel() {} })
    );
    HTMLElement.prototype.animate =
      animate as unknown as typeof HTMLElement.prototype.animate;
    const onOpen = vi.fn();

    wrap(
      <>
        <MobileNavigation onNavigate={() => {}} onTweet={() => {}} />
        <NotificationSnackbar onNotificationClick={onOpen} />
      </>
    );

    const toast = await screen.findByTestId('notification-arrival');
    expect(toast).toHaveStyle({ position: 'fixed', left: '12px' });
    expect(toast).toHaveStyle({
      bottom:
        'calc(var(--torq-mobile-nav-height) + var(--torq-safe-bottom) + 12px)',
    });
    expect(screen.getByLabelText(/Hides in \d+ seconds/)).toBeInTheDocument();

    // The menu button carries the unread dot now that the bottom bar is gone.
    const bell = screen.getByLabelText('Menu', { selector: 'button' });
    expect(bell).toHaveAttribute('data-torq-notification-bell', '');
    toast.getBoundingClientRect = () => rect(40, 400, 300, 80);
    bell.getBoundingClientRect = () => rect(171, 620, 48, 48);

    fireEvent.click(screen.getByLabelText('close'));

    await waitFor(() => {
      expect(screen.queryByTestId('notification-arrival')).toBeNull();
    });
    const exit = animate.mock.calls.find((call) =>
      JSON.stringify(call[0]).includes('scale(0.08)')
    );
    expect(exit?.[0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          transform: 'translateX(5px) translateY(204px) scale(0.08)',
        }),
      ])
    );
    expect(onOpen).not.toHaveBeenCalled();
    expect(animate).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ transform: 'scale(1.22)' }),
      ]),
      expect.objectContaining({ duration: 420 })
    );
    // The icon bumps, not the button, whose transform parks it.
    const bump = animate.mock.calls.findIndex((call) =>
      JSON.stringify(call[0]).includes('scale(1.22)')
    );
    const bumped = animate.mock.contexts[bump] as unknown as HTMLElement;
    expect(bumped).not.toBe(bell);
    expect(bell).toContainElement(bumped);
    expect(bumped).toHaveClass('MuiBadge-root');
  });

  it('fades down instead of flying to a menu button that is parked', async () => {
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    const animate = vi.fn(() => ({
      finished: Promise.resolve(),
      cancel() {},
    }));
    HTMLElement.prototype.animate =
      animate as unknown as typeof HTMLElement.prototype.animate;

    wrap(
      <>
        <MobileNavigation
          forceHidden
          onNavigate={() => {}}
          onTweet={() => {}}
        />
        <NotificationSnackbar />
      </>
    );
    const toast = await screen.findByTestId('notification-arrival');
    const bell = screen.getByLabelText('Menu', { selector: 'button' });
    expect(bell).toHaveAttribute('data-parked', 'true');
    // Faded out where it rests, so it still has a box on screen.
    toast.getBoundingClientRect = () => rect(40, 400, 300, 80);
    bell.getBoundingClientRect = () => rect(171, 620, 48, 48);

    fireEvent.click(screen.getByLabelText('close'));

    await waitFor(() => {
      expect(screen.queryByTestId('notification-arrival')).toBeNull();
    });
    const frames = JSON.stringify(animate.mock.calls);
    expect(frames).not.toContain('scale(0.08)');
    expect(frames).not.toContain('scale(1.22)');
    expect(frames).toContain('translateY(18px) scale(0.96)');
  });

  it('fades down instead of flying under the open side bar', async () => {
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    const animate = vi.fn(() => ({
      finished: Promise.resolve(),
      cancel() {},
    }));
    HTMLElement.prototype.animate =
      animate as unknown as typeof HTMLElement.prototype.animate;

    wrap(
      <>
        <MobileNavigation onNavigate={() => {}} onTweet={() => {}} />
        <NotificationSnackbar />
      </>
    );
    const toast = await screen.findByTestId('notification-arrival');
    const bell = screen.getByLabelText('Menu', { selector: 'button' });
    fireEvent.click(bell);
    // Not parked: the side bar's paper simply covers it.
    expect(bell).toHaveAttribute('data-parked', 'false');
    const paper = document.querySelector('.MuiDrawer-paper');
    expect(paper).not.toBeNull();
    // jsdom does no hit testing of its own.
    const elementFromPoint = vi.fn(() => paper);
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: elementFromPoint,
    });
    toast.getBoundingClientRect = () => rect(40, 400, 300, 80);
    bell.getBoundingClientRect = () => rect(171, 620, 48, 48);

    try {
      fireEvent.click(screen.getByLabelText('close'));
      await waitFor(() => {
        expect(screen.queryByTestId('notification-arrival')).toBeNull();
      });
    } finally {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    }
    expect(elementFromPoint).toHaveBeenCalledWith(195, 644);
    const frames = JSON.stringify(animate.mock.calls);
    expect(frames).not.toContain('scale(0.08)');
    expect(frames).not.toContain('scale(1.22)');
    expect(frames).toContain('translateY(18px) scale(0.96)');
  });

  it('opens notifications as soon as the card is tapped', async () => {
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    let finish = () => {};
    const animate = vi.fn(() => ({
      finished: new Promise<void>((resolve) => {
        finish = resolve;
      }),
      cancel() {},
    }));
    HTMLElement.prototype.animate =
      animate as unknown as typeof HTMLElement.prototype.animate;
    const onOpen = vi.fn();

    wrap(<NotificationSnackbar onNotificationClick={onOpen} />);
    const toast = await screen.findByTestId('notification-arrival');
    toast.getBoundingClientRect = () => rect(40, 400, 300, 80);
    fireEvent.click(screen.getByTestId('notification-card'));

    // No waiting for a flight: the card only gives way under the finger.
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenLastCalledWith(
      [
        expect.objectContaining({ opacity: 1 }),
        { transform: 'scale(0.96)', opacity: 0 },
      ],
      expect.objectContaining({ duration: 160 })
    );
    expect(screen.getByTestId('notification-arrival')).toBeInTheDocument();

    finish();
    await waitFor(() => {
      expect(screen.queryByTestId('notification-arrival')).toBeNull();
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

function postNote(id: string, userName: string, ago = 0): Notification {
  return {
    id: `post-${id}`,
    type: 'post',
    userName,
    message: 'posted',
    timestamp: Date.now() - ago,
    unread: true,
    postId: id,
    postName: userName,
  };
}

/** A feed card for the post, laid out inside the viewport. */
function placePostCard(postId: string, top = 120) {
  const card = document.createElement('article');
  card.setAttribute('data-torq-post-id', postId);
  card.getBoundingClientRect = () => rect(0, top, 360, 200);
  document.body.appendChild(card);
  return card;
}

describe('notifications about posts already on screen', () => {
  beforeEach(() => {
    localStorage.clear();
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    HTMLElement.prototype.animate = vi.fn(() => ({
      finished: Promise.resolve(),
      cancel() {},
    })) as unknown as typeof HTMLElement.prototype.animate;
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    HTMLElement.prototype.animate = originalAnimate;
    document
      .querySelectorAll('[data-torq-post-id]')
      .forEach((card) => card.remove());
  });

  it('shows no card for a post the feed already shows', async () => {
    placePostCard('p1');
    wrap(<NotificationSnackbar />, [postNote('p1', 'Mugician')]);

    await waitFor(() => {
      expect(readSeenNotifications('alice')['post-p1']).toBeDefined();
    });
    expect(screen.queryByTestId('notification-arrival')).toBeNull();
  });

  it('still announces a post that is scrolled out of view', async () => {
    placePostCard('p1', 4000);
    wrap(<NotificationSnackbar />, [postNote('p1', 'Mugician')]);
    expect(await screen.findByTestId('notification-arrival')).toHaveTextContent(
      '@Mugician posted'
    );
  });

  it('puts the card away quietly when its post comes into view', async () => {
    const onOpen = vi.fn();
    wrap(<NotificationSnackbar onNotificationClick={onOpen} />, [
      postNote('p1', 'Mugician'),
    ]);
    await screen.findByTestId('notification-arrival');

    placePostCard('p1');

    await waitFor(() => {
      expect(screen.queryByTestId('notification-arrival')).toBeNull();
    });
    const animate = HTMLElement.prototype.animate as unknown as ReturnType<
      typeof vi.fn
    >;
    expect(JSON.stringify(animate.mock.calls)).not.toContain('scale(0.08)');
    expect(onOpen).not.toHaveBeenCalled();
    expect(readSeenNotifications('alice')['post-p1']).toBeDefined();
  });

  it('shows the newest arrival and counts the others', async () => {
    placePostCard('p1');
    wrap(<NotificationSnackbar />, [
      postNote('p1', 'OnScreen'),
      postNote('p2', 'Older', 60_000),
      postNote('p3', 'Newest', 1000),
      postNote('p4', 'Oldest', 120_000),
    ]);
    const card = await screen.findByTestId('notification-card');
    expect(card).toHaveTextContent('@Newest posted');
    expect(card).toHaveTextContent('+2 more');
  });
});
