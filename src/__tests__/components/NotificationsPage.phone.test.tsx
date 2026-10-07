import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { NotificationsPage } from '../../components/NotificationsPage';
import {
  isLoadingNotificationsAtom,
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';
import { subscribeNotificationRefresh } from '../../utils/homeFeedRefresh';
import { PULL_MIN_SPIN_MS } from '../../utils/pullToRefresh';
import { resetScrollChrome } from '../../utils/scrollChrome';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

const like: Notification = {
  id: 'like-POST_1',
  type: 'like',
  userName: 'alice',
  message: 'liked your recent post',
  timestamp: Date.now(),
  unread: true,
  postId: 'POST_1',
  postName: 'me',
};

const follow: Notification = {
  id: 'follow-bob',
  type: 'follower',
  userName: 'bob',
  message: 'followed you',
  timestamp: Date.now() - 60_000,
  unread: true,
};

const realMatchMedia = window.matchMedia;

function phoneScreen() {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width: 1000px'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function renderPage(
  notifications: Notification[],
  props: Parameters<typeof NotificationsPage>[0] = {},
  store = createStore()
) {
  store.set(notificationsAtom, notifications);
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <NotificationsPage {...props} />
      </ThemeProvider>
    </Provider>
  );
  return store;
}

function touch(type: string, target: Element, y: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', {
    value: type === 'touchend' ? [] : [{ clientX: 100, clientY: y }],
  });
  act(() => {
    target.dispatchEvent(event);
  });
}

async function scrollTo(top: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
  fireEvent.scroll(window);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

function pull(target: Element) {
  touch('touchstart', target, 100);
  for (let y = 110; y <= 260; y += 10) touch('touchmove', target, y);
  touch('touchend', target, 260);
}

describe('NotificationsPage on a phone', () => {
  beforeEach(() => {
    localStorage.clear();
    phoneScreen();
  });

  afterEach(async () => {
    window.matchMedia = realMatchMedia;
    vi.useRealTimers();
    await scrollTo(0);
    resetScrollChrome();
  });

  it('opens a notification from the keyboard and draws one line between rows', () => {
    const onPostClick = vi.fn();
    renderPage([like, follow], { onPostClick });

    const row = screen
      .getByText(/liked your recent post/)
      .closest('[role="button"]') as HTMLElement;
    expect(row).toHaveAttribute('tabindex', '0');
    expect(document.querySelectorAll('hr')).toHaveLength(0);

    fireEvent.keyDown(row, { key: 'Enter' });
    expect(onPostClick).toHaveBeenCalledWith('POST_1', 'me');
  });

  it('refreshes the list when pulled down', () => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
    const refresh = vi.fn();
    const stop = subscribeNotificationRefresh(refresh);
    renderPage([like]);

    pull(screen.getByText(/liked your recent post/));

    expect(refresh).toHaveBeenCalledTimes(1);
    const indicator = screen.getByTestId('pull-refresh-indicator');
    expect(indicator.dataset.phase).toBe('refreshing');
    expect(indicator).toHaveTextContent('Refreshing notifications');
    stop();
  });

  it('keeps the spinner up until an empty list has loaded', async () => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
    const store = createStore();
    const stop = subscribeNotificationRefresh(() => {
      store.set(isLoadingNotificationsAtom, true);
    });
    renderPage([], {}, store);
    const indicator = screen.getByTestId('pull-refresh-indicator');

    pull(screen.getByText('No notifications yet'));
    await act(async () => {
      vi.advanceTimersByTime(PULL_MIN_SPIN_MS * 3);
    });
    expect(indicator.dataset.phase).toBe('refreshing');

    await act(async () => {
      store.set(isLoadingNotificationsAtom, false);
    });
    await act(async () => {
      vi.advanceTimersByTime(PULL_MIN_SPIN_MS);
    });
    expect(indicator.dataset.phase).not.toBe('refreshing');
    stop();
  });

  it('slides the title and filters away while you read down the list', async () => {
    renderPage([like, follow]);
    const header = screen.getByTestId('notifications-header');
    expect(header).toHaveAttribute('data-hidden', 'false');

    await scrollTo(200);
    await scrollTo(260);
    expect(header).toHaveAttribute('data-hidden', 'true');

    await scrollTo(220);
    expect(header).toHaveAttribute('data-hidden', 'false');
  });

  it('scrolls the chosen filter chip into view', () => {
    renderPage([like]);
    const likes = screen.getByRole('button', { name: 'Likes' });
    const row = likes.parentElement as HTMLElement;
    Object.defineProperty(row, 'scrollWidth', { value: 500 });
    Object.defineProperty(row, 'clientWidth', { value: 360 });
    row.getBoundingClientRect = () => ({ left: 0, width: 360 }) as DOMRect;
    likes.getBoundingClientRect = () => ({ left: 400, width: 80 }) as DOMRect;
    const scrollBy = vi.fn();
    row.scrollBy = scrollBy as typeof row.scrollBy;

    fireEvent.click(likes);

    expect(scrollBy).toHaveBeenCalledWith({ left: 260, behavior: 'smooth' });
  });
});
