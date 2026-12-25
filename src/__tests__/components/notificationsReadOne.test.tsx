import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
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
