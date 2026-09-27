import { afterEach, describe, expect, it, vi } from 'vitest';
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

function wrap(ui: ReactNode) {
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
      [notificationsAtom, [note]],
      [notificationSoundEnabledAtom, false],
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
  expect(
    screen.getByText('Click to view your notifications')
  ).toBeInTheDocument();
  expect(screen.getByLabelText(/Hides in \d+ seconds/)).toHaveTextContent(
    /\d+s/
  );
});

describe('mobile notification arrival', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    HTMLElement.prototype.animate = originalAnimate;
  });

  it('rests at the lower left, then flies into the notification bell', async () => {
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    const animate = vi.fn(() => ({
      finished: Promise.resolve(),
      cancel() {},
    }));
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

    const bell = screen.getByLabelText('Notifications', { hidden: true });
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
  });

  it('opens notifications after the toast finishes flying', async () => {
    window.matchMedia = phoneMatchMedia as typeof window.matchMedia;
    HTMLElement.prototype.animate = vi.fn(() => ({
      finished: Promise.resolve(),
      cancel() {},
    })) as unknown as typeof HTMLElement.prototype.animate;
    const onOpen = vi.fn();

    wrap(<NotificationSnackbar onNotificationClick={onOpen} />);
    const toast = await screen.findByTestId('notification-arrival');
    toast.getBoundingClientRect = () => rect(40, 400, 300, 80);
    fireEvent.click(screen.getByText('Click to view your notifications'));

    await waitFor(() => expect(onOpen).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('notification-arrival')).toBeNull();
  });
});
