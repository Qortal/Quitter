import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { NotificationsPage } from '../../components/NotificationsPage';
import {
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';
import { hiddenUsersAtom } from '../../state/global/settings';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

const revMention: Notification = {
  id: 'rev-mention-REV_1',
  type: 'rev-mention',
  userName: 'Simon James',
  message: 'mentioned you in a Rev',
  timestamp: Date.now(),
  unread: true,
  revName: 'Simon James',
  revIdentifier: 'REV_1',
};

const revReply: Notification = {
  id: 'rev-reply-REV_REPLY_1',
  type: 'rev-reply',
  userName: 'bob',
  message: 'replied to your Rev',
  timestamp: Date.now() - 30_000,
  unread: true,
  revName: 'me',
  revIdentifier: 'REV_2',
};

const postReply: Notification = {
  id: 'reply-REPLY_1',
  type: 'reply',
  userName: 'cara',
  message: 'replied to your post',
  timestamp: Date.now() - 45_000,
  unread: true,
  postId: 'REPLY_1',
  postName: 'cara',
};

const like: Notification = {
  id: 'like-POST_1',
  type: 'like',
  userName: 'alice',
  message: 'liked your recent post',
  timestamp: Date.now() - 60_000,
  unread: true,
  postId: 'POST_1',
  postName: 'me',
};

function OpenedRev() {
  const { pathname, search } = useLocation();
  const { name, identifier } = useParams();
  return (
    <div data-testid="opened-rev" data-path={pathname} data-search={search}>
      {`${name} / ${identifier}`}
    </div>
  );
}

function renderPage(notifications: Notification[]) {
  const store = createStore();
  store.set(notificationsAtom, notifications);
  const onPostClick = vi.fn();
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter initialEntries={['/notifications']}>
          <Routes>
            <Route
              path="/notifications"
              element={<NotificationsPage onPostClick={onPostClick} />}
            />
            <Route path="/rev/:name/:identifier" element={<OpenedRev />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </Provider>
  );
  return { store, onPostClick };
}

function message(text: string) {
  return screen.getByText(
    (_, element) => element?.tagName === 'P' && element.textContent === text
  );
}

function queryMessage(text: string) {
  return screen.queryByText(
    (_, element) => element?.tagName === 'P' && element.textContent === text
  );
}

describe('NotificationsPage Revs', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('says who mentioned you in a Rev and lists it under Mentions', async () => {
    renderPage([revMention, like]);
    const user = userEvent.setup();
    const mentioned = '@Simon James mentioned you in a Rev';

    expect(message(mentioned).querySelector('strong')).toHaveTextContent(
      '@Simon James'
    );

    await user.click(screen.getByRole('button', { name: 'Mentions' }));
    expect(message(mentioned)).toBeInTheDocument();
    expect(screen.queryByText(/liked your recent post/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Likes' }));
    expect(queryMessage(mentioned)).toBeNull();
  });

  it('opens the Rev when tapped', async () => {
    const { store, onPostClick } = renderPage([revMention]);
    const user = userEvent.setup();

    await user.click(message('@Simon James mentioned you in a Rev'));

    const opened = screen.getByTestId('opened-rev');
    expect(opened).toHaveAttribute('data-path', '/rev/Simon%20James/REV_1');
    expect(opened).toHaveAttribute('data-search', '');
    expect(opened).toHaveTextContent('Simon James / REV_1');
    expect(onPostClick).not.toHaveBeenCalled();
    expect(store.get(notificationsAtom)[0].unread).toBe(false);
  });

  it('lists a Rev reply under Replies, next to post replies', async () => {
    renderPage([revMention, revReply, postReply]);
    const user = userEvent.setup();
    const replied = '@bob replied to your Rev';

    expect(message(replied).querySelector('strong')).toHaveTextContent('@bob');

    await user.click(screen.getByRole('button', { name: 'Replies' }));
    expect(message(replied)).toBeInTheDocument();
    expect(message('@cara replied to your post')).toBeInTheDocument();
    expect(queryMessage('@Simon James mentioned you in a Rev')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Mentions' }));
    expect(queryMessage(replied)).toBeNull();
  });

  it('opens your Rev with its replies showing when a reply is tapped', async () => {
    const { store, onPostClick } = renderPage([revReply]);
    const user = userEvent.setup();

    await user.click(message('@bob replied to your Rev'));

    const opened = screen.getByTestId('opened-rev');
    expect(opened).toHaveAttribute('data-path', '/rev/me/REV_2');
    expect(opened).toHaveAttribute('data-search', '?replies=1');
    expect(onPostClick).not.toHaveBeenCalled();
    expect(store.get(notificationsAtom)[0].unread).toBe(false);
  });

  it('drops the Rev mentions of someone you hide at once, but keeps their Rev replies', () => {
    const fromSimon = { ...revReply, userName: 'Simon James' };
    const { store } = renderPage([revMention, fromSimon, postReply]);
    expect(message('@Simon James mentioned you in a Rev')).toBeInTheDocument();

    act(() => store.set(hiddenUsersAtom, ['Simon James']));

    expect(queryMessage('@Simon James mentioned you in a Rev')).toBeNull();
    expect(message('@Simon James replied to your Rev')).toBeInTheDocument();
    expect(message('@cara replied to your post')).toBeInTheDocument();
  });
});
