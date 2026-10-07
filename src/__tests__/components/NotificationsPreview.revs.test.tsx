import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { NotificationsPreview } from '../../components/NotificationsPreview';
import {
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

const revMention: Notification = {
  id: 'rev-mention-REV_1',
  type: 'rev-mention',
  userName: 'bob',
  message: 'mentioned you in a Rev',
  timestamp: Date.now(),
  unread: true,
  revName: 'bob',
  revIdentifier: 'REV_1',
};

const revReply: Notification = {
  id: 'rev-reply-REV_REPLY_1',
  type: 'rev-reply',
  userName: 'cara',
  message: 'replied to your Rev',
  timestamp: Date.now(),
  unread: true,
  revName: 'me',
  revIdentifier: 'REV_2',
};

function OpenedRev() {
  const { pathname, search } = useLocation();
  return (
    <div data-testid="opened-rev" data-path={pathname} data-search={search} />
  );
}

function renderPreview(notifications: Notification[]) {
  const store = createStore();
  store.set(notificationsAtom, notifications);
  const onItemOpen = vi.fn();
  const onPostClick = vi.fn();
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route
              path="/"
              element={
                <NotificationsPreview
                  onSeeAll={() => {}}
                  onPostClick={onPostClick}
                  onItemOpen={onItemOpen}
                />
              }
            />
            <Route path="/rev/:name/:identifier" element={<OpenedRev />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </Provider>
  );
  return { onItemOpen, onPostClick };
}

function message(text: string) {
  return screen.getByText(
    (_, element) => element?.tagName === 'P' && element.textContent === text
  );
}

describe('NotificationsPreview Revs', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('opens the Rev from the preview and closes the preview', async () => {
    const { onItemOpen, onPostClick } = renderPreview([revMention]);
    const user = userEvent.setup();
    const item = message('@bob mentioned you in a Rev');

    expect(
      item
        .closest('button')
        ?.querySelector('[data-testid="AlternateEmailIcon"]')
    ).toBeTruthy();
    await user.click(item);

    const opened = screen.getByTestId('opened-rev');
    expect(opened).toHaveAttribute('data-path', '/rev/bob/REV_1');
    expect(opened).toHaveAttribute('data-search', '');
    expect(onItemOpen).toHaveBeenCalledTimes(1);
    expect(onPostClick).not.toHaveBeenCalled();
  });

  it('opens your Rev with its replies from a reply in the preview', async () => {
    const { onItemOpen, onPostClick } = renderPreview([revReply]);
    const user = userEvent.setup();
    const item = message('@cara replied to your Rev');

    expect(
      item.closest('button')?.querySelector('[data-testid="ReplyIcon"]')
    ).toBeTruthy();
    await user.click(item);

    const opened = screen.getByTestId('opened-rev');
    expect(opened).toHaveAttribute('data-path', '/rev/me/REV_2');
    expect(opened).toHaveAttribute('data-search', '?replies=1');
    expect(onItemOpen).toHaveBeenCalledTimes(1);
    expect(onPostClick).not.toHaveBeenCalled();
  });
});
