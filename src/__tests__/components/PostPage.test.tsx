import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { createStore, Provider } from 'jotai';

const onNewReply = vi.fn();

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice' } }),
  usePublish: () => ({ fetchPublish: vi.fn() }),
}));

vi.mock('../../hooks/useConversationRoot', () => ({
  useConversationRoot: (_postName: string, postId: string) => {
    const root = {
      data: { text: 'Root post body', timestamp: 1, name: 'alice' },
      qortalMetadata: {
        identifier: 'POST_1',
        name: 'alice',
        service: 'DOCUMENT',
      },
    };
    const reply = {
      data: {
        text: 'Reply body',
        timestamp: 1,
        name: 'bob',
        location: {
          name: 'alice',
          identifier: 'POST_1',
          service: 'DOCUMENT',
        },
      },
      qortalMetadata: {
        identifier: 'REPLY_A',
        name: 'bob',
        service: 'DOCUMENT',
      },
    };
    return {
      opened: postId === 'POST_1' ? root : reply,
      root,
      rootId: 'POST_1',
      rootName: 'alice',
      focusId: postId === 'POST_1' ? null : 'REPLY_A',
      expandParentIds: ['POST_1'],
      isLoading: false,
      hasResource: true,
    };
  },
}));

const threadState = vi.hoisted(() => ({
  branches: {} as Record<string, unknown>,
  isLoadingRoot: false,
}));

vi.mock('../../hooks/useConversationThread', () => ({
  useConversationThread: () => ({
    branches: threadState.branches,
    displayPosts: () => [],
    expand: vi.fn(),
    collapse: vi.fn(),
    loadMore: vi.fn(),
    prefetch: vi.fn(),
    focus: vi.fn(),
    isLoadingRoot: threadState.isLoadingRoot,
    loadedCardCount: 0,
  }),
}));

vi.mock('../../components/ReplyThread', () => ({
  ReplyThread: ({
    rootId,
    focusId,
    onNewReply: reply,
  }: {
    rootId: string;
    focusId?: string | null;
    onNewReply: (
      postId: string,
      postName: string,
      content: { text: string; media: [] }
    ) => void;
  }) => (
    <div data-testid="reply-thread">
      <span>thread-root:{rootId}</span>
      <span>focus:{focusId}</span>
      <button
        type="button"
        onClick={() => reply('REPLY_A', 'bob', { text: 'child', media: [] })}
      >
        Nested publish
      </button>
    </div>
  ),
}));

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: ({
    post,
    onClick,
    onReply,
  }: {
    post: {
      data: { text: string };
      qortalMetadata: { identifier: string; name: string };
    };
    onClick?: (postId: string, postName: string) => void;
    onReply?: (postId: string, postName: string) => void;
  }) => (
    <div>
      {post.data.text}
      <button
        type="button"
        onClick={() =>
          onReply?.(post.qortalMetadata.identifier, post.qortalMetadata.name)
        }
      >
        Reply
      </button>
      <button
        type="button"
        onClick={() =>
          onClick?.(post.qortalMetadata.identifier, post.qortalMetadata.name)
        }
      >
        Open this post
      </button>
      <button type="button" onClick={() => onClick?.('PARENT_1', 'simon')}>
        Open parent post
      </button>
    </div>
  ),
}));

vi.mock('../../components/NewPostInput', () => ({
  NewPostInput: () => (
    <div data-testid="new-post-composer" tabIndex={0}>
      root composer
    </div>
  ),
}));

import { PostPage } from '../../components/PostPage';

describe('PostPage conversation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    threadState.branches = {};
    threadState.isLoadingRoot = false;
  });

  it('renders the opened reply and lists replies to that reply', () => {
    const store = createStore();
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="REPLY_A" postName="bob" onNewReply={onNewReply} />
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getByText('Reply body')).toBeInTheDocument();
    expect(screen.queryByText('Root post body')).not.toBeInTheDocument();
    expect(screen.getByText('thread-root:REPLY_A')).toBeInTheDocument();
    expect(screen.getByText(/^focus:/).textContent).toBe('focus:');
  });

  it('keeps a nested publish on the immediate parent', async () => {
    const store = createStore();
    const user = userEvent.setup();
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="REPLY_A" postName="bob" onNewReply={onNewReply} />
        </ThemeProvider>
      </Provider>
    );

    await user.click(screen.getByRole('button', { name: 'Nested publish' }));
    expect(onNewReply).toHaveBeenCalledWith('REPLY_A', 'bob', {
      text: 'child',
      media: [],
    });
  });

  it('uses the composer under the post instead of the reply dialog', async () => {
    const onReply = vi.fn();
    const store = createStore();
    const user = userEvent.setup();
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage
            postId="POST_1"
            postName="alice"
            onReply={onReply}
            onNewReply={onNewReply}
          />
        </ThemeProvider>
      </Provider>
    );

    await user.click(screen.getByRole('button', { name: 'Reply' }));

    expect(onReply).not.toHaveBeenCalled();
    expect(screen.getByTestId('new-post-composer')).toHaveFocus();
  });

  it('opens the quoted parent and stays put when the reply itself is clicked', async () => {
    const onPostClick = vi.fn();
    const store = createStore();
    const user = userEvent.setup();
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="REPLY_A" postName="bob" onPostClick={onPostClick} />
        </ThemeProvider>
      </Provider>
    );

    await user.click(screen.getByRole('button', { name: 'Open this post' }));
    expect(onPostClick).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Open parent post' }));
    expect(onPostClick).toHaveBeenCalledWith('PARENT_1', 'simon', undefined);
  });

  it('dims the post while the first replies load, then clears it', () => {
    threadState.isLoadingRoot = true;
    threadState.branches = {
      POST_1: {
        loading: true,
        loadingMore: false,
        expanded: true,
        bodiesLoaded: false,
        metas: [],
        posts: {},
      },
    };
    const store = createStore();
    const view = () => (
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="POST_1" postName="alice" />
        </ThemeProvider>
      </Provider>
    );
    const { rerender, container } = render(view());

    expect(screen.getByTestId('replies-loading-pill')).toHaveTextContent(
      'Loading replies'
    );
    expect(screen.getByTestId('replies-loading-progress')).toBeInTheDocument();
    expect(
      container.querySelector('[data-replies-loading]')
    ).toBeInTheDocument();

    threadState.isLoadingRoot = false;
    threadState.branches = {
      POST_1: {
        loading: false,
        loadingMore: false,
        expanded: true,
        bodiesLoaded: true,
        metas: [],
        posts: {},
      },
    };
    rerender(view());

    expect(
      screen.queryByTestId('replies-loading-pill')
    ).not.toBeInTheDocument();
    expect(container.querySelector('[data-replies-loading]')).toBeNull();
  });

  it('does not dim again when more replies load after the first load', () => {
    threadState.branches = {
      POST_1: {
        loading: false,
        loadingMore: false,
        expanded: true,
        bodiesLoaded: true,
        metas: [],
        posts: {},
      },
    };
    const store = createStore();
    const view = () => (
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="POST_1" postName="alice" />
        </ThemeProvider>
      </Provider>
    );
    const { rerender } = render(view());
    expect(
      screen.queryByTestId('replies-loading-pill')
    ).not.toBeInTheDocument();

    threadState.branches = {
      POST_1: {
        loading: false,
        loadingMore: true,
        expanded: true,
        bodiesLoaded: true,
        metas: [],
        posts: {},
      },
    };
    rerender(view());

    expect(
      screen.queryByTestId('replies-loading-pill')
    ).not.toBeInTheDocument();
  });

  it('keeps the desktop post title and leaves the phone back button off the top bar', () => {
    const store = createStore();
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="REPLY_A" postName="bob" />
        </ThemeProvider>
      </Provider>
    );

    const header = screen.getByRole('button', { name: 'Back' }).parentElement;
    expect(header).toHaveAttribute('data-post-page-header');
    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    expect(css).toContain('@media (max-width: 1000px)');
    expect(css).toContain('display: none');
    expect(css).toContain('padding: 12px 8px 0px');
  });
});
