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

const rootState = vi.hoisted(() => ({
  failed: false,
  retry: (() => {}) as () => void,
  /** What the opened reply answers, first post first. */
  ancestors: [] as Array<{
    data: { text: string; timestamp: number; name: string };
    qortalMetadata: { identifier: string; name: string; service: string };
  }>,
}));

vi.mock('../../hooks/useConversationRoot', () => ({
  useConversationRoot: (postName: string, postId: string) => {
    if (rootState.failed) {
      return {
        opened: null,
        root: null,
        ancestors: [],
        rootId: postId,
        rootName: postName,
        focusId: null,
        expandParentIds: [postId],
        isLoading: false,
        hasResource: null,
        retry: rootState.retry,
      };
    }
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
      ancestors: postId === 'POST_1' ? [] : rootState.ancestors,
      rootId: 'POST_1',
      rootName: 'alice',
      focusId: postId === 'POST_1' ? null : 'REPLY_A',
      expandParentIds: ['POST_1'],
      isLoading: false,
      hasResource: true,
      retry: rootState.retry,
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
    parentShownAbove,
  }: {
    post: {
      data: { text: string };
      qortalMetadata: { identifier: string; name: string };
    };
    onClick?: (postId: string, postName: string) => void;
    onReply?: (postId: string, postName: string) => void;
    parentShownAbove?: boolean;
  }) => (
    <div
      data-testid={`post-${post.qortalMetadata.identifier}`}
      data-parent-above={parentShownAbove ? '' : undefined}
    >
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
    rootState.failed = false;
    rootState.ancestors = [];
  });

  it('offers to try again when the post could not be fetched', async () => {
    const retry = vi.fn();
    rootState.failed = true;
    rootState.retry = retry;
    const user = userEvent.setup();
    render(
      <Provider store={createStore()}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="POST_1" postName="alice" />
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getByText("Couldn't Fetch Post")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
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

  it('shows what the reply answers above it, from the first post down', async () => {
    const post = (identifier: string, name: string, text: string) => ({
      data: { text, timestamp: 1, name },
      qortalMetadata: { identifier, name, service: 'DOCUMENT' },
    });
    rootState.ancestors = [
      post('POST_1', 'alice', 'Root post body'),
      post('MID_1', 'carol', 'Middle reply'),
    ];
    const onPostClick = vi.fn();
    const user = userEvent.setup();
    const { container } = render(
      <Provider store={createStore()}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="REPLY_A" postName="bob" onPostClick={onPostClick} />
        </ThemeProvider>
      </Provider>
    );

    const order = [...container.querySelectorAll('[data-testid^="post-"]')].map(
      (node) => node.getAttribute('data-testid')
    );
    expect(order).toEqual(['post-POST_1', 'post-MID_1', 'post-REPLY_A']);
    // The reply's own quoted parent would say it twice.
    expect(screen.getByTestId('post-REPLY_A')).toHaveAttribute(
      'data-parent-above'
    );
    expect(screen.getByTestId('post-POST_1')).not.toHaveAttribute(
      'data-parent-above'
    );
    // The replies under it are still the opened reply's.
    expect(screen.getByText('thread-root:REPLY_A')).toBeInTheDocument();

    const [openRoot] = screen.getAllByRole('button', {
      name: 'Open this post',
    });
    await user.click(openRoot);
    expect(onPostClick).toHaveBeenCalledWith('POST_1', 'alice');
  });

  it('folds the middle of a long chain until asked', async () => {
    const post = (identifier: string) => ({
      data: { text: `${identifier} body`, timestamp: 1, name: 'n' },
      qortalMetadata: { identifier, name: 'n', service: 'DOCUMENT' },
    });
    rootState.ancestors = ['A', 'B', 'C', 'D', 'E'].map(post);
    const user = userEvent.setup();
    render(
      <Provider store={createStore()}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="REPLY_A" postName="bob" />
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getByText('A body')).toBeInTheDocument();
    expect(screen.getByText('E body')).toBeInTheDocument();
    expect(screen.queryByText('C body')).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Show 3 more replies' })
    );
    for (const id of ['B', 'C', 'D']) {
      expect(screen.getByText(`${id} body`)).toBeInTheDocument();
    }
  });

  it('keeps the page readable while the first replies load', () => {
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
    const { container } = render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPage postId="POST_1" postName="alice" />
        </ThemeProvider>
      </Provider>
    );

    // No dim, pill, or bar over the page: the thread shows its own ghosts.
    expect(screen.queryByTestId('replies-loading-pill')).toBeNull();
    expect(screen.queryByTestId('replies-loading-progress')).toBeNull();
    expect(container.querySelector('[data-replies-loading]')).toBeNull();
    expect(container.querySelector('[aria-busy]')).toBeNull();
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
