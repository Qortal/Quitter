import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const useMediaQuery = vi.fn();

vi.mock('@mui/material', async () => {
  const actual =
    await vi.importActual<typeof import('@mui/material')>('@mui/material');
  return {
    ...actual,
    useMediaQuery: (query: unknown) => useMediaQuery(query),
  };
});

import { LikedBy, ReactionUsers } from '../../components/LikedBy';
import { Provider, createStore } from 'jotai';
import { hiddenUsersAtom } from '../../state/global/settings';
import type { ReplyPreview } from '../../hooks/useReplyThread';

const renderLikedBy = (canHover: boolean, onUserClick = vi.fn()) => {
  useMediaQuery.mockReturnValue(canHover);
  return {
    onUserClick,
    user: userEvent.setup(),
    ...render(
      <ThemeProvider theme={createTheme()}>
        <LikedBy
          count={2}
          likers={[
            { userName: 'alice', timestamp: 2 },
            { userName: 'bob', timestamp: 1 },
          ]}
          onUserClick={onUserClick}
        >
          <button type="button">Heart</button>
        </LikedBy>
      </ThemeProvider>
    ),
  };
};

describe('LikedBy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('draws a loading ring on the heart and hides the count until likes arrive', () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <LikedBy count={0} likers={[]} isLoading>
          <button type="button">Heart</button>
        </LikedBy>
      </ThemeProvider>
    );

    expect(
      screen.getByRole('progressbar', { name: 'Loading likes' })
    ).toBeInTheDocument();
    expect(screen.getByText('Heart')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Loading likes' })
    ).toBeInTheDocument();
  });

  it('draws a loading ring for comments and reposts', () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers kind="reply" count={0} users={[]} isLoading>
          <button type="button">Comment</button>
        </ReactionUsers>
        <ReactionUsers kind="repost" count={0} users={[]} isLoading>
          <button type="button">Repost</button>
        </ReactionUsers>
      </ThemeProvider>
    );

    expect(
      screen.getByRole('progressbar', { name: 'Loading comments' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Loading reposts' })
    ).toBeInTheDocument();
    expect(screen.getByText('Comment')).toBeInTheDocument();
    expect(screen.getByText('Repost')).toBeInTheDocument();
  });

  it('opens who liked from the heart or the count on your own post', async () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <LikedBy
          count={2}
          likers={[
            { userName: 'alice', timestamp: 2 },
            { userName: 'bob', timestamp: 1 },
          ]}
          openOnPress
        >
          <button type="button">Heart</button>
        </LikedBy>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByText('Heart'));
    expect(
      await screen.findByTestId('like-accounts-sheet')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Liked by 2 people' })
    ).toBeInTheDocument();
  });

  it('opens who liked from the count on your own post', async () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <LikedBy
          count={2}
          likers={[{ userName: 'alice', timestamp: 2 }]}
          openOnPress
        >
          <button type="button">Heart</button>
        </LikedBy>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Liked by 2 people' }));
    expect(
      await screen.findByTestId('like-accounts-sheet')
    ).toBeInTheDocument();
  });

  it('does not underline the like count on hover', () => {
    renderLikedBy(true);
    const count = screen.getByRole('button', { name: 'Liked by 2 people' });
    const className = count.className
      .split(' ')
      .find((name) => name.startsWith('css-'));
    const css = [...document.querySelectorAll('style')]
      .map((style) => style.textContent || '')
      .join('\n');
    const hoverRule = css
      .split('}')
      .find((chunk) => chunk.includes(`${className}:hover`));
    expect(hoverRule).toContain('text-decoration:none');
    expect(hoverRule).not.toContain('text-decoration:underline');
  });

  it('does not underline the reply count on hover', () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[
            { userName: 'alice', timestamp: 2 },
            { userName: 'bob', timestamp: 1 },
          ]}
        >
          <button type="button">Comment</button>
        </ReactionUsers>
      </ThemeProvider>
    );
    const count = screen.getByRole('button', { name: '2 comments' });
    const className = count.className
      .split(' ')
      .find((name) => name.startsWith('css-'));
    const css = [...document.querySelectorAll('style')]
      .map((style) => style.textContent || '')
      .join('\n');
    const hoverRule = css
      .split('}')
      .find((chunk) => chunk.includes(`${className}:hover`));
    expect(hoverRule).toContain('text-decoration:none');
    expect(hoverRule).not.toContain('text-decoration:underline');
  });

  it('highlights the reply icon and count as one control', () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[
            { userName: 'alice', timestamp: 2 },
            { userName: 'bob', timestamp: 1 },
          ]}
        >
          <button type="button" className="MuiIconButton-root">
            Comment
          </button>
        </ReactionUsers>
      </ThemeProvider>
    );
    const css = [...document.querySelectorAll('style')]
      .map((style) => style.textContent || '')
      .join('\n');
    const root = screen.getByTestId('reply-accounts-hover');
    const rootClass = root.className
      .split(' ')
      .find((name) => name.startsWith('css-'));
    const count = screen.getByRole('button', { name: '2 comments' });
    const countClass = count.className
      .split(' ')
      .find((name) => name.startsWith('css-'));
    const rootHover = css
      .split('}')
      .find((chunk) => chunk.includes(`${rootClass}:hover`));
    const countHover = css
      .split('}')
      .find((chunk) => chunk.includes(`${countClass}:hover`));
    expect(rootHover).toContain('background-color');
    expect(countHover).not.toContain('background-color');
  });

  it('shows likers on hover when the pointer can hover', async () => {
    const { user } = renderLikedBy(true);
    const count = screen.getByRole('button', { name: 'Liked by 2 people' });

    expect(screen.queryByText('@alice')).not.toBeInTheDocument();
    await user.hover(count);

    expect(await screen.findByText('@alice')).toBeInTheDocument();
    expect(screen.getByText('@bob')).toBeInTheDocument();

    await user.unhover(count);
    await waitFor(() => {
      expect(screen.queryByText('@alice')).not.toBeInTheDocument();
    });
  });

  it('keeps the popup open on hover and opens a profile on click', async () => {
    const { onUserClick } = renderLikedBy(true);
    const hoverRoot = screen.getByTestId('like-accounts-hover');
    fireEvent.mouseEnter(hoverRoot);

    const panel = await screen.findByTestId('like-accounts-panel');
    expect(panel).toHaveStyle({ width: 'max-content' });
    expect(window.getComputedStyle(hoverRoot).zIndex).toBe('30');
    const card = panel.firstElementChild as HTMLElement;
    expect(window.getComputedStyle(card).boxShadow).toContain('12px');
    expect(window.getComputedStyle(card).borderRadius).toBe('16px');
    fireEvent.mouseEnter(panel);
    expect(screen.getByText('@alice')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));
    expect(onUserClick).toHaveBeenCalledWith('alice');
  });

  it('drops the popup below the count when the top of the screen would cut it', async () => {
    const box = (top: number, height: number) =>
      ({
        top,
        bottom: top + height,
        left: 400,
        right: 440,
        width: 40,
        height,
        x: 400,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(box(60, 32));
    const height = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockReturnValue(320);
    try {
      renderLikedBy(true);
      fireEvent.mouseEnter(screen.getByTestId('like-accounts-hover'));
      const panel = await screen.findByTestId('like-accounts-panel');
      expect(panel).toHaveAttribute('data-placement', 'below');
      expect(panel).toHaveStyle({ top: '100%' });

      fireEvent.mouseLeave(screen.getByTestId('like-accounts-hover'));
      rect.mockReturnValue(box(600, 32));
      fireEvent.mouseEnter(screen.getByTestId('like-accounts-hover'));
      expect(await screen.findByTestId('like-accounts-panel')).toHaveAttribute(
        'data-placement',
        'above'
      );
    } finally {
      rect.mockRestore();
      height.mockRestore();
    }
  });

  it('opens a sheet on click when hover is unavailable', async () => {
    const { user, onUserClick } = renderLikedBy(false);
    await user.click(screen.getByRole('button', { name: 'Liked by 2 people' }));

    expect(await screen.findByText('@alice')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /@alice/i }));
    expect(onUserClick).toHaveBeenCalledWith('alice');
  });

  it('closes the mobile likes sheet when dragged down', async () => {
    const { user } = renderLikedBy(false);
    await user.click(screen.getByRole('button', { name: 'Liked by 2 people' }));
    expect(await screen.findByText('@alice')).toBeInTheDocument();

    const handle = screen.getByTestId('like-sheet-handle');
    fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 180, pointerId: 1 });

    await waitFor(() => {
      expect(screen.queryByText('@alice')).not.toBeInTheDocument();
    });
  });

  it('shows each paragraph of a comment on its own line', async () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={1}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'alice',
              timestamp: 10,
              text: 'First idea, @Simon James. Second idea.',
              body: 'First idea, @{Simon James}.\n\nSecond idea.',
              isEncrypted: false,
              replies: [],
            },
          ]}
        />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '1 comment' }));
    const preview = await screen.findByText(
      (_content, node) =>
        node?.textContent === 'First idea, @Simon James.\nSecond idea.' &&
        node.tagName === 'P'
    );
    expect(getComputedStyle(preview).whiteSpace).toBe('pre-line');
  });

  it('shows a SuperLike reply in gold, but only for a checked payment from its author', async () => {
    useMediaQuery.mockReturnValue(false);
    const comment = (
      identifier: string,
      userName: string,
      text: string
    ): ReplyPreview => ({
      identifier,
      userName,
      timestamp: 10,
      text,
      isEncrypted: false,
      superLikeSignature: 'SIG',
      replies: [],
    });
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[{ userName: 'bob', timestamp: 1 }]}
          superLikes={{ SIG: { name: 'bob', emoji: '🔥', amount: 10 } }}
          comments={[
            comment('reply-bob', 'bob', 'Loved it'),
            // Copies bob's tag, but the payment wasn't his.
            comment('reply-eve', 'eve', 'Me too'),
          ]}
        />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '2 comments' }));
    const bob = await screen.findByTestId('reply-comment-reply-bob');
    expect(
      within(bob).getByLabelText('SuperLike 🔥, 10 QORT')
    ).toBeInTheDocument();
    const eve = screen.getByTestId('reply-comment-reply-eve');
    expect(within(eve).queryByTestId('comment-superlike-mark')).toBeNull();
  });

  it('closes the mobile comments sheet when dragged down', async () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={1}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'alice',
              timestamp: 10,
              text: 'Top comment',
              isEncrypted: false,
              replies: [],
            },
          ]}
        />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '1 comment' }));
    expect(await screen.findByText('Top comment')).toBeInTheDocument();

    const handle = screen.getByTestId('reply-sheet-handle');
    fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 180, pointerId: 1 });

    await waitFor(() => {
      expect(screen.queryByText('Top comment')).not.toBeInTheDocument();
    });
  });

  it('closes the comments sheet when the feed is swiped down', async () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <div data-testid="feed">Feed</div>
        <ReactionUsers
          kind="reply"
          count={1}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'alice',
              timestamp: 10,
              text: 'Top comment',
              isEncrypted: false,
              replies: [],
            },
          ]}
        />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '1 comment' }));
    expect(await screen.findByText('Top comment')).toBeInTheDocument();

    const feed = screen.getByTestId('feed');
    fireEvent.pointerDown(feed, {
      clientY: 30,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerMove(feed, {
      clientY: 140,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerUp(feed, {
      clientY: 140,
      pointerId: 1,
      pointerType: 'touch',
    });

    await waitFor(() => {
      expect(screen.queryByText('Top comment')).not.toBeInTheDocument();
    });
  });

  it('does not open the post when the like count is tapped', async () => {
    const onPostClick = vi.fn();
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <div onClick={onPostClick}>
          <LikedBy
            count={2}
            likers={[
              { userName: 'alice', timestamp: 2 },
              { userName: 'bob', timestamp: 1 },
            ]}
          />
        </div>
      </ThemeProvider>
    );

    const count = screen.getByRole('button', { name: 'Liked by 2 people' });
    fireEvent.pointerDown(count);
    fireEvent.click(count);

    expect(onPostClick).not.toHaveBeenCalled();
    expect(await screen.findByText('@alice')).toBeInTheDocument();
  });

  it('shows likers on heart hover', async () => {
    const { user } = renderLikedBy(true);
    const heart = screen.getByTestId('like-accounts-icon');

    await user.hover(heart);
    expect(await screen.findByText('@alice')).toBeInTheDocument();
  });

  it('shows a comments loader while reply bodies are fetching', () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={null}
          commentsLoading
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByTestId('reply-comments-loader')).toBeInTheDocument();
    expect(screen.getByText('Loading comments…')).toBeInTheDocument();
  });

  it('does not repeat comments on hover when they are already on the page', () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'alice',
              timestamp: 1,
              text: 'Already shown below',
              isEncrypted: false,
              replies: [],
            },
          ]}
          showPreview={false}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(
      screen.queryByTestId('reply-accounts-panel')
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Already shown below')).not.toBeInTheDocument();
  });

  it('renders nested reply text and opens a profile from the comment', () => {
    const onUserClick = vi.fn();
    const comments: ReplyPreview[] = [
      {
        identifier: 'reply-a',
        userName: 'alice',
        timestamp: 10,
        text: 'Top comment',
        isEncrypted: false,
        replies: [
          {
            identifier: 'reply-b',
            userName: 'bob',
            timestamp: 20,
            text: 'Nested reply',
            isEncrypted: false,
            replies: [],
          },
        ],
      },
    ];

    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={comments}
          onUserClick={onUserClick}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByText('Top comment')).toBeInTheDocument();
    expect(screen.getByText('Nested reply')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /@bob/i }));
    expect(onUserClick).toHaveBeenCalledWith('bob');
  });

  it('folds a reply from someone you hid unless the post is yours', () => {
    const comments: ReplyPreview[] = [
      {
        identifier: 'reply-a',
        userName: 'bob',
        timestamp: 10,
        text: 'From a hidden person',
        isEncrypted: false,
        replies: [],
      },
    ];
    const renderFor = (postAuthor: string) => {
      const store = createStore();
      store.set(hiddenUsersAtom, ['bob']);
      return render(
        <Provider store={store}>
          <ThemeProvider theme={createTheme()}>
            <ReactionUsers
              kind="reply"
              count={1}
              users={[{ userName: 'bob', timestamp: 1 }]}
              comments={comments}
              postAuthor={postAuthor}
              ownNames={['alice', 'Torq']}
            />
          </ThemeProvider>
        </Provider>
      );
    };

    useMediaQuery.mockReturnValue(true);
    const view = renderFor('dave');
    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.queryByText('From a hidden person')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('From a hidden person')).toBeInTheDocument();
    view.unmount();

    renderFor('torq');
    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByText('From a hidden person')).toBeInTheDocument();
    expect(screen.queryByTestId('hidden-reply')).not.toBeInTheDocument();
  });

  it("shows a hidden person's SuperLike message on someone else's post", () => {
    const store = createStore();
    store.set(hiddenUsersAtom, ['bob']);
    useMediaQuery.mockReturnValue(true);
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReactionUsers
            kind="reply"
            count={1}
            users={[{ userName: 'bob', timestamp: 1 }]}
            comments={[
              {
                identifier: 'reply-a',
                userName: 'bob',
                timestamp: 10,
                text: 'Paid to say this',
                isEncrypted: false,
                superLikeSignature: 'SIG',
                replies: [],
              },
            ]}
            superLikes={{ SIG: { name: 'bob', emoji: '🔥', amount: 10 } }}
            postAuthor="dave"
            ownNames={['alice']}
          />
        </ThemeProvider>
      </Provider>
    );
    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByText('Paid to say this')).toBeInTheDocument();
    expect(screen.queryByTestId('hidden-reply')).not.toBeInTheDocument();
  });

  it('lists a reply whose text has not downloaded yet', () => {
    const comments: ReplyPreview[] = [
      {
        identifier: 'reply-a',
        userName: 'alice',
        timestamp: 10,
        text: 'Top comment',
        isEncrypted: false,
        replies: [
          {
            identifier: 'reply-b',
            userName: 'bob',
            timestamp: 20,
            text: '',
            isEncrypted: false,
            bodyState: 'loading',
            replies: [],
          },
          {
            identifier: 'reply-c',
            userName: 'carol',
            timestamp: 30,
            text: '',
            isEncrypted: false,
            bodyState: 'unavailable',
            replies: [],
          },
        ],
      },
    ];

    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={3}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={comments}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByText('3 comments')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('reply-comment-reply-b')).getByText(
        'Loading comment…'
      )
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('reply-comment-reply-c')).getByText(
        'Couldn’t load this comment yet'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText('Commented')).not.toBeInTheDocument();
  });

  it('shows the poll answer a reply author chose', () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[{ userName: 'alice', timestamp: 1 }]}
          pollChoices={{ alice: 'Sunrise' }}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'Alice',
              timestamp: 10,
              text: 'Top comment',
              isEncrypted: false,
              replies: [
                {
                  identifier: 'reply-b',
                  userName: 'bob',
                  timestamp: 20,
                  text: 'Nested reply',
                  isEncrypted: false,
                  replies: [],
                },
              ],
            },
          ]}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByTestId('poll-choice')).toHaveTextContent('Sunrise');
    expect(screen.getByTestId('poll-choice')).toHaveAttribute(
      'aria-label',
      'Voted Sunrise'
    );
    expect(screen.getByText('Nested reply')).toBeInTheDocument();
    expect(screen.getAllByTestId('poll-choice')).toHaveLength(1);
  });

  it('opens the reply that was pressed in the comments peek', () => {
    const onOpenComment = vi.fn();
    const onUserClick = vi.fn();
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={2}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'alice',
              timestamp: 10,
              text: 'Top comment',
              isEncrypted: false,
              replies: [
                {
                  identifier: 'reply-b',
                  userName: 'bob',
                  timestamp: 20,
                  text: 'Nested reply',
                  isEncrypted: false,
                  replies: [],
                },
              ],
            },
          ]}
          onOpenComment={onOpenComment}
          onUserClick={onUserClick}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    const bobCard = screen.getByTestId('open-reply-reply-b');
    const aliceCard = screen.getByTestId('open-reply-reply-a');
    expect(bobCard).not.toBe(aliceCard);
    expect(window.getComputedStyle(bobCard).borderTopWidth).not.toBe('0px');

    const account = screen.getByRole('button', { name: 'Open @bob' });
    expect(window.getComputedStyle(account).flexGrow).toBe('0');
    fireEvent.click(account);
    expect(onUserClick).toHaveBeenCalledWith('bob');
    expect(onOpenComment).not.toHaveBeenCalled();

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    fireEvent.click(screen.getByText('Nested reply'));
    expect(onOpenComment).toHaveBeenCalledWith(
      expect.objectContaining({ identifier: 'reply-b', userName: 'bob' })
    );
    expect(onUserClick).toHaveBeenCalledTimes(1);
  });

  it('replaces raw attachment links with a small media icon', () => {
    const video =
      'qortal://use-embed/ATTACHMENT?name=Simon+James&service=VIDEO&identifier=subscreen_trailervid_abc&mimeType=video%2Fmp4&fileName=trailer.mp4';
    const gif =
      'qortal://use-embed/IMAGE?name=alice&identifier=gif-wave&service=IMAGE&mimeType=image%2Fgif&timestamp=1';
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={4}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-video',
              userName: 'alice',
              timestamp: 10,
              text: `Bugonia Trailer ${video}`,
              isEncrypted: false,
              replies: [
                {
                  identifier: 'reply-gif',
                  userName: 'bob',
                  timestamp: 11,
                  text: gif,
                  isEncrypted: false,
                  replies: [],
                },
                {
                  identifier: 'reply-photo',
                  userName: 'cara',
                  timestamp: 12,
                  text: 'Look',
                  mediaKinds: ['image'],
                  isEncrypted: false,
                  replies: [],
                },
                {
                  identifier: 'reply-poll',
                  userName: 'dana',
                  timestamp: 13,
                  text: '',
                  mediaLabel: 'Started a poll',
                  isEncrypted: false,
                  replies: [],
                },
              ],
            },
          ]}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByText('Bugonia Trailer')).toBeInTheDocument();
    expect(screen.getByText('Look')).toBeInTheDocument();
    expect(screen.queryByText(/use-embed/)).not.toBeInTheDocument();
    expect(screen.queryByText('Started a poll')).not.toBeInTheDocument();
    expect(screen.getByTestId('comment-media-video')).toHaveTextContent(
      'Video'
    );
    expect(screen.getByTestId('comment-media-gif')).toHaveTextContent('GIF');
    expect(screen.getByTestId('comment-media-image')).toHaveTextContent(
      'Photo'
    );
    expect(screen.getByTestId('comment-media-poll')).toHaveTextContent('Poll');
  });

  it('marks a commenter who also reposted in the comments popup', () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={1}
          users={[{ userName: 'bob', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'bob',
              timestamp: 10,
              text: 'Hidden user comment',
              isEncrypted: false,
              replies: [],
            },
          ]}
          alsoReposted={[{ userName: 'bob', timestamp: 3 }]}
          alsoLiked={[{ userName: 'bob', timestamp: 2 }]}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByText('Hidden user comment')).toBeInTheDocument();
    expect(screen.getByTestId('also-reposted')).toBeInTheDocument();
    expect(screen.getByTestId('also-liked')).toBeInTheDocument();
  });

  it('lets the user reply to a comment from the popup', () => {
    const onCommentReply = vi.fn();
    const onOpenComment = vi.fn();
    const comments: ReplyPreview[] = [
      {
        identifier: 'reply-a',
        userName: 'alice',
        timestamp: 10,
        text: 'Top comment',
        isEncrypted: false,
        replies: [],
      },
    ];

    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={1}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={comments}
          onCommentReply={onCommentReply}
          onOpenComment={onOpenComment}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    fireEvent.click(screen.getByRole('button', { name: 'Reply to @alice' }));
    expect(onCommentReply).toHaveBeenCalledWith(comments[0]);
    expect(onOpenComment).not.toHaveBeenCalled();
  });

  it('opens a write-a-quick-reply prompt when there are no comments', () => {
    const onQuickReply = vi.fn();
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={0}
          users={[]}
          comments={[]}
          onQuickReply={onQuickReply}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    expect(screen.getByText('Write a quick reply')).toBeInTheDocument();
    expect(
      screen.queryByTestId('reply-quick-compose-icon')
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('reply-quick-compose'));
    expect(onQuickReply).toHaveBeenCalledTimes(1);
  });

  it('puts a write-a-quick-reply icon in the popup when comments exist', () => {
    const onQuickReply = vi.fn();
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={1}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'alice',
              timestamp: 10,
              text: 'Top comment',
              isEncrypted: false,
              replies: [],
            },
          ]}
          onQuickReply={onQuickReply}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Write a quick reply' })
    );
    expect(onQuickReply).toHaveBeenCalledTimes(1);
  });

  it('lets the user open the full conversation from the comments peek', () => {
    const onOpenThread = vi.fn();
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ReactionUsers
          kind="reply"
          count={1}
          users={[{ userName: 'alice', timestamp: 1 }]}
          comments={[
            {
              identifier: 'reply-a',
              userName: 'alice',
              timestamp: 10,
              text: 'Top comment',
              isEncrypted: false,
              replies: [],
            },
          ]}
          onOpenThread={onOpenThread}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    fireEvent.click(screen.getByTestId('view-full-thread'));
    expect(onOpenThread).toHaveBeenCalledTimes(1);
  });

  it('shows a repost badge in the likes popup when that person also reposted', async () => {
    useMediaQuery.mockReturnValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <LikedBy
          count={2}
          likers={[
            { userName: 'alice', timestamp: 2 },
            { userName: 'bob', timestamp: 1 },
          ]}
          alsoReposted={[{ userName: 'bob', timestamp: 3 }]}
          alsoCommented={[{ userName: 'alice', timestamp: 4 }]}
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('like-accounts-hover'));
    expect(await screen.findByText('@bob')).toBeInTheDocument();
    expect(screen.getByTestId('also-reposted')).toBeInTheDocument();
    expect(screen.getByTestId('also-commented')).toBeInTheDocument();
    expect(screen.queryByTestId('also-liked')).toBeNull();
  });

  it('does not treat a zero count as interactive', () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <LikedBy count={0} likers={[]} />
      </ThemeProvider>
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('0'));
    expect(screen.queryByText('No likes yet')).not.toBeInTheDocument();
  });
});
