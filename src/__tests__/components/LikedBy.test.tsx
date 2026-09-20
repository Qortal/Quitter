import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const useMediaQuery = vi.fn();

vi.mock('@mui/material', async () => {
  const actual = await vi.importActual<typeof import('@mui/material')>(
    '@mui/material'
  );
  return {
    ...actual,
    useMediaQuery: (query: unknown) => useMediaQuery(query),
  };
});

import { LikedBy, ReactionUsers } from '../../components/LikedBy';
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
    fireEvent.mouseEnter(panel);
    expect(screen.getByText('@alice')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));
    expect(onUserClick).toHaveBeenCalledWith('alice');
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

  it('lets the user reply to a comment from the popup', () => {
    const onCommentReply = vi.fn();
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
        />
      </ThemeProvider>
    );

    fireEvent.mouseEnter(screen.getByTestId('reply-accounts-hover'));
    fireEvent.click(screen.getByRole('button', { name: 'Reply to @alice' }));
    expect(onCommentReply).toHaveBeenCalledWith(comments[0]);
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
    expect(screen.queryByTestId('reply-quick-compose-icon')).not.toBeInTheDocument();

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
    fireEvent.click(screen.getByRole('button', { name: 'Write a quick reply' }));
    expect(onQuickReply).toHaveBeenCalledTimes(1);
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
