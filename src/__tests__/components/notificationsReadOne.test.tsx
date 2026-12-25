import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { NotificationsPage } from '../../components/NotificationsPage';
import { NotificationsPreview } from '../../components/NotificationsPreview';
import { useUnreadNotificationDot } from '../../hooks/useUnreadNotificationDot';
import {
  hasUnreadNotificationsAtom,
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

function reply(id: string, timestamp: number): Notification {
  return {
    id,
    type: 'reply',
    userName: id,
    message: 'replied to you',
    timestamp,
    unread: true,
    postId: `POST_${id}`,
    postName: id,
  };
}

function Page() {
  return <NotificationsPage onPostClick={() => {}} />;
}

function Preview() {
  return <NotificationsPreview onSeeAll={() => {}} onPostClick={() => {}} />;
}

/** The app shell, which keeps the bell in step with the list. */
function Shell({ children }: { children: React.ReactNode }) {
  useUnreadNotificationDot(false);
  return <>{children}</>;
}

/** A fresh store each time, as after closing and reopening Torq. */
function open(List: () => React.ReactElement, notifications: Notification[]) {
  const store = createStore();
  store.set(notificationsAtom, notifications);
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <Shell>
          <List />
        </Shell>
      </ThemeProvider>
    </Provider>
  );
  // Past any delay after which a listed notification could be marked.
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  return store;
}

function row(name: string) {
  const found = [...document.querySelectorAll<HTMLElement>('[data-seen]')].find(
    (element) => element.textContent?.includes(`@${name} `)
  );
  if (!found) throw new Error(`No notification from ${name}`);
  return found;
}

/** By its text: finding a button by role is slow on a long list. */
function button(label: string) {
  const found = screen
    .getAllByText(label)
    .map((element) => element.closest('button'))
    .find((element) => element != null);
  if (!found) throw new Error(`No button called ${label}`);
  return found;
}

const markAll = () => button('Mark all as read');

const readStates = () =>
  ['ann', 'bob', 'cat'].map((name) => row(name).dataset.seen);

describe.each([
  ['the notifications page', Page],
  ['the notifications panel', Preview],
])('reading one notification in %s', (_, List) => {
  let list: Notification[];

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    const now = Date.now();
    list = [
      reply('ann', now - 1000),
      reply('bob', now - 2000),
      reply('cat', now - 3000),
    ];
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('marks only the one you opened, also after reopening Torq', () => {
    open(List, list);
    expect(readStates()).toEqual(['false', 'false', 'false']);

    fireEvent.click(row('bob'));
    expect(readStates()).toEqual(['false', 'true', 'false']);

    cleanup();
    open(List, list);
    expect(readStates()).toEqual(['false', 'true', 'false']);
  });

  it('keeps them unread when you only look at the list', () => {
    open(List, list);
    cleanup();
    open(List, list);
    expect(readStates()).toEqual(['false', 'false', 'false']);
  });

  it('marks them all with the button, also after reopening Torq', () => {
    open(List, list);
    expect(markAll()).toBeEnabled();

    fireEvent.click(markAll());
    expect(readStates()).toEqual(['true', 'true', 'true']);
    expect(markAll()).toBeDisabled();

    cleanup();
    open(List, list);
    expect(readStates()).toEqual(['true', 'true', 'true']);
    expect(markAll()).toBeDisabled();
  });

  it('leaves one that comes in after the button was pressed unread', () => {
    const store = open(List, list.slice(1));
    fireEvent.click(markAll());

    act(() => {
      store.set(notificationsAtom, (prev) => [list[0], ...prev]);
    });
    expect(readStates()).toEqual(['false', 'true', 'true']);
    expect(markAll()).toBeEnabled();
  });
});

describe('marking all as read', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('covers the other filters on the page', () => {
    vi.useFakeTimers();
    open(Page, [
      reply('ann', Date.now() - 1000),
      { ...reply('bob', Date.now() - 2000), type: 'follower' },
    ]);
    fireEvent.click(button('Replies'));
    fireEvent.click(markAll());
    fireEvent.click(button('ALL'));
    expect(row('ann').dataset.seen).toBe('true');
    expect(row('bob').dataset.seen).toBe('true');
  });

  it('covers those past the end of the panel', () => {
    vi.useFakeTimers();
    const many = Array.from({ length: 60 }, (_, index) =>
      reply(`user${index}`, Date.now() - (index + 1) * 1000)
    );
    const store = open(Preview, many);
    fireEvent.click(markAll());
    expect(store.get(notificationsAtom).some(({ unread }) => unread)).toBe(
      false
    );
    cleanup();
    open(Page, many);
    expect(document.querySelectorAll('[data-seen="false"]')).toHaveLength(0);
  });
});

describe('the bell beside the notifications panel', () => {
  beforeEach(() => localStorage.clear());

  it('stays off for unread ones the open panel lists, late ones included', () => {
    vi.useFakeTimers();
    const store = open(Preview, [reply('ann', Date.now() - 1000)]);
    expect(store.get(hasUnreadNotificationsAtom)).toBe(false);

    act(() => {
      // Newer than this device's clock, as when it runs behind the node.
      store.set(notificationsAtom, (prev) => [
        reply('bob', Date.now() + 90_000),
        ...prev,
      ]);
    });
    expect(row('bob').dataset.seen).toBe('false');
    expect(store.get(hasUnreadNotificationsAtom)).toBe(false);
    vi.useRealTimers();
  });
});
