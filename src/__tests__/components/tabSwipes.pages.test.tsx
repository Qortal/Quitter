import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { NotificationsPage } from '../../components/NotificationsPage';
import { SearchPage } from '../../components/SearchPage';
import { notificationsAtom } from '../../state/global/notifications';
import { resetPostNavigationSuppress } from '../../utils/textSelection';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
  ResourceListDisplay: () => null,
  LoaderListStatus: {},
}));

vi.mock('../../hooks/useHashtagTrends', () => ({
  useHashtagTrends: () => ({ trends: [], isLoading: false, error: null }),
}));

vi.mock('../../hooks/useCreatorRanks', () => ({
  useCreatorRanks: () => ({ creators: [], isLoading: false, error: null }),
}));

const TOUCH = { pointerId: 1, pointerType: 'touch', isPrimary: true };

/** A finger across `target` from `from` to `to`, let go there. */
function swipe(target: Element, from: number, to: number) {
  fireEvent.pointerDown(target, { ...TOUCH, clientX: from, clientY: 300 });
  fireEvent.pointerMove(target, {
    ...TOUCH,
    clientX: (from + to) / 2,
    clientY: 300,
  });
  fireEvent.pointerMove(target, { ...TOUCH, clientX: to, clientY: 300 });
  fireEvent.pointerUp(target, { ...TOUCH, clientX: to, clientY: 300 });
}

/** Lets the content slide out before the new tab opens. */
async function slideOut() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
}

function pressed(name: string) {
  return screen.getByRole('button', { name }).getAttribute('aria-pressed');
}

/** A Notifications chip by its value: Followers words it two ways. */
function chipPressed(value: string) {
  return document
    .querySelector(`button[value="${value}"]`)
    ?.getAttribute('aria-pressed');
}

afterEach(() => {
  resetPostNavigationSuppress();
});

describe('Notifications filters', () => {
  function renderNotifications(inWindow = false) {
    const store = createStore();
    store.set(notificationsAtom, [
      {
        id: 'follow-bob',
        type: 'follower',
        userName: 'bob',
        message: 'followed you',
        timestamp: Date.now(),
        unread: true,
      },
    ]);
    const page = (
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <NotificationsPage />
        </ThemeProvider>
      </Provider>
    );
    render(inWindow ? <div data-swipe-back="on">{page}</div> : page);
    return screen.getByTestId('notifications-tab-panel');
  }

  it('moves to the next filter with a swipe to the left', async () => {
    const panel = renderNotifications();
    expect(chipPressed('all')).toBe('true');
    swipe(panel, 700, 300);
    await slideOut();
    expect(chipPressed('followers')).toBe('true');

    swipe(panel, 300, 700);
    await slideOut();
    expect(chipPressed('all')).toBe('true');
  });

  it('leaves a swipe back from the first filter to the window', async () => {
    const panel = renderNotifications(true);
    swipe(panel, 300, 700);
    await slideOut();
    expect(chipPressed('all')).toBe('true');
    expect(panel.style.transform).toBe('');
  });
});

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}</output>;
}

describe('Discover tabs', () => {
  it('moves between Creators, Users, Hashtags and SuperLiked with sideways swipes', async () => {
    render(
      <MemoryRouter initialEntries={['/search/creators']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
          <Where />
        </ThemeProvider>
      </MemoryRouter>
    );
    const panel = screen.getByTestId('discover-tab-panel');
    swipe(panel, 700, 300);
    await slideOut();
    expect(screen.getByTestId('where').textContent).toBe('/search/users');
    expect(pressed('Users')).toBe('true');

    swipe(panel, 700, 300);
    await slideOut();
    expect(screen.getByTestId('where').textContent).toBe('/search/hashtags');

    swipe(panel, 700, 300);
    await slideOut();
    expect(screen.getByTestId('where').textContent).toBe('/search/superliked');

    // SuperLiked is the last tab: the content only gives a little.
    swipe(panel, 700, 300);
    await slideOut();
    expect(screen.getByTestId('where').textContent).toBe('/search/superliked');
  });
});
