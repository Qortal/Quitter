import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { NotificationsPage } from '../../components/NotificationsPage';
import { notificationsAtom } from '../../state/global/notifications';
import { rememberSeenNotifications } from '../../utils/notificationTimestamp';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

describe('NotificationsPage likes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows one combined like notification and opens that post', async () => {
    const store = createStore();
    store.set(notificationsAtom, [
      {
        id: 'like-POST_1',
        type: 'like',
        userName: 'alice',
        actorNames: ['alice', 'bob', 'cara', 'dave', 'erin'],
        message: 'liked your recent post',
        timestamp: Date.now(),
        unread: true,
        postId: 'POST_1',
        postName: 'me',
      },
    ]);
    const onPostClick = vi.fn();
    const user = userEvent.setup();

    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <NotificationsPage onPostClick={onPostClick} />
        </ThemeProvider>
      </Provider>
    );

    const message = screen.getByText(
      (_, element) =>
        element?.tagName === 'P' &&
        element.textContent ===
          '@alice, @bob, @cara, and 2 more liked your recent post'
    );

    const likes = screen.getByRole('button', { name: 'Likes' });
    const replies = screen.getByRole('button', { name: 'Replies' });
    expect(likes.parentElement).toBe(replies.parentElement);
    expect(likes.compareDocumentPosition(replies) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      0
    );
    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    // Phones scroll a row of full-size chips instead of squeezing labels.
    expect(css).toContain('border-radius: 999px');
    expect(css).toContain('min-height: 40px');
    expect(css).not.toContain('11.5px');
    expect(css).toContain('flex-wrap: nowrap');
    expect(css).not.toContain('flex-wrap: wrap');

    await user.click(likes);
    expect(message).toBeTruthy();

    await user.click(message);
    expect(onPostClick).toHaveBeenCalledWith('POST_1', 'me');
  });

  it('colors unseen notifications differently from ones already previewed', () => {
    rememberSeenNotifications('me', [{ id: 'like-seen', timestamp: 20 }]);
    const store = createStore();
    store.set(notificationsAtom, [
      {
        id: 'like-seen',
        type: 'like',
        userName: 'alice',
        message: 'liked your recent post',
        timestamp: 20,
        unread: true,
        postId: 'SEEN',
        postName: 'me',
      },
      {
        id: 'like-new',
        type: 'like',
        userName: 'bob',
        message: 'liked your recent post',
        timestamp: 30,
        unread: true,
        postId: 'NEW',
        postName: 'me',
      },
    ]);

    const { container } = render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <NotificationsPage />
        </ThemeProvider>
      </Provider>
    );

    const seen = container.querySelector('[data-seen="true"]');
    const fresh = container.querySelector('[data-seen="false"]');
    expect(seen).toBeTruthy();
    expect(fresh).toBeTruthy();
    expect(getComputedStyle(seen as Element).backgroundColor).not.toBe(
      getComputedStyle(fresh as Element).backgroundColor
    );
    expect(getComputedStyle(fresh as Element).boxShadow).toContain('3px');
  });
});