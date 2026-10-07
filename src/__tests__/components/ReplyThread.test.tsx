import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { createStore, Provider } from 'jotai';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice' } }),
  usePublish: () => ({ fetchPublish: vi.fn() }),
  formatTimestamp: () => '1h',
  VideoPlayer: () => null,
  Service: {},
  QortalMetadata: {},
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useReplies', () => ({
  useReplies: (postId: string) => ({
    count: postId === 'reply-a' ? 1 : 0,
    users: [],
    isLoading: false,
  }),
}));

// Every card counts as on screen. Tests can flip it to re-render only the
// reply nodes, the way the viewport observer does while scrolling.
const viewport = vi.hoisted(() => {
  let visible = true;
  const listeners = new Set<() => void>();
  return {
    get: () => visible,
    set(next: boolean) {
      visible = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
});

vi.mock('../../hooks/useIntersectionObserver', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useIntersectionObserver: () =>
      useSyncExternalStore(viewport.subscribe, viewport.get),
  };
});

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: ({
    post,
    onReply,
    onClick,
    isReplyInThread,
    replyCountOverride,
  }: {
    post: {
      qortalMetadata: { identifier: string; name: string };
      data: { text: string };
    };
    onReply: (id: string, name: string) => void;
    onClick: (id: string, name: string) => void;
    isReplyInThread?: boolean;
    replyCountOverride?: number;
  }) => (
    <div>
      <span>{post.data.text}</span>
      <span data-testid={`reply-count-${post.qortalMetadata.identifier}`}>
        {replyCountOverride ?? 0}
      </span>
      {isReplyInThread ? <span>in-thread</span> : null}
      <button
        type="button"
        onClick={() =>
          onReply(post.qortalMetadata.identifier, post.qortalMetadata.name)
        }
      >
        Reply
      </button>
      <button
        type="button"
        onClick={() =>
          onClick(post.qortalMetadata.identifier, post.qortalMetadata.name)
        }
      >
        Open {post.qortalMetadata.identifier}
      </button>
      <button type="button" onClick={() => onClick('PARENT_1', 'simon')}>
        Open quoted parent
      </button>
    </div>
  ),
}));

vi.mock('../../components/NewPostInput', () => ({
  NewPostInput: ({
    onPost,
    placeholder,
  }: {
    onPost: (content: { text: string; media: [] }) => void;
    placeholder?: string;
  }) => (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onPost({ text: 'nested from torq', media: [] });
      }}
    >
      <input aria-label="inline-reply" placeholder={placeholder} />
      <button type="submit">Publish nested</button>
    </form>
  ),
}));

vi.mock('../../utils/pageScroll', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/pageScroll')>()),
  glideRevealIntoView: vi.fn(() => () => {}),
}));

import { ReplyThread } from '../../components/ReplyThread';
import type { UseConversationThreadResult } from '../../hooks/useConversationThread';
import type { PostData } from '../../components/Post';
import { glideRevealIntoView } from '../../utils/pageScroll';
import { expandNestedRepliesAtom } from '../../state/global/settings';
import {
  confirmOptimisticReply,
  createOptimisticReply,
  optimisticRepliesAtom,
} from '../../state/global/optimisticReplies';
import {
  pendingReplyBody,
  rememberReplyPreviews,
  resetReplyPreviewCache,
} from '../../hooks/replyThread';
import {
  peekReplyCount,
  publishReplyCount,
  resetReplyCounts,
} from '../../hooks/replyCountStore';

const replyA: PostData = {
  data: { text: 'Top reply', timestamp: 1, name: 'bob' },
  qortalMetadata: {
    identifier: 'reply-a',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

const replyB: PostData = {
  data: { text: 'Nested reply', timestamp: 2, name: 'carol' },
  qortalMetadata: {
    identifier: 'reply-b',
    name: 'carol',
    service: 'DOCUMENT',
    created: 2,
  } as PostData['qortalMetadata'],
};

const replyD: PostData = {
  data: { text: 'Other top reply', timestamp: 3, name: 'dave' },
  qortalMetadata: {
    identifier: 'reply-d',
    name: 'dave',
    service: 'DOCUMENT',
    created: 3,
  } as PostData['qortalMetadata'],
};

function threadStub(
  overrides: Partial<UseConversationThreadResult> = {}
): UseConversationThreadResult {
  return {
    branches: {
      POST_1: {
        parentId: 'POST_1',
        rawMetas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
        inheritedMetas: [],
        metas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
        posts: { 'reply-a': replyA },
        expanded: true,
        loading: false,
        loadingMore: false,
        hasMore: false,
        metasLoaded: true,
        bodiesLoaded: true,
        fetchedCount: 1,
      },
      'reply-a': {
        parentId: 'reply-a',
        rawMetas: [{ identifier: 'reply-b', name: 'carol', created: 2 }],
        inheritedMetas: [],
        metas: [{ identifier: 'reply-b', name: 'carol', created: 2 }],
        posts: { 'reply-b': replyB },
        expanded: false,
        loading: false,
        loadingMore: false,
        hasMore: false,
        metasLoaded: true,
        bodiesLoaded: true,
        fetchedCount: 1,
      },
    },
    displayPosts: (parentId: string) => {
      if (parentId === 'POST_1') return [replyA];
      if (parentId === 'reply-a') return [replyB];
      return [];
    },
    expand: vi.fn(async () => {}),
    collapse: vi.fn(),
    loadMore: vi.fn(async () => {}),
    prefetch: vi.fn(async () => {}),
    focus: vi.fn(async () => {}),
    isLoadingRoot: false,
    loadedCardCount: 1,
    epoch: 0,
    ...overrides,
  };
}

function renderThread(
  thread: UseConversationThreadResult,
  onNewReply = vi.fn(),
  expandNested = false
) {
  const store = createStore();
  store.set(expandNestedRepliesAtom, expandNested);
  return {
    onNewReply,
    store,
    user: userEvent.setup(),
    ...render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReplyThread
            rootId="POST_1"
            thread={thread}
            focusId="reply-b"
            onNewReply={onNewReply}
          />
        </ThemeProvider>
      </Provider>
    ),
  };
}

function phoneMedia(phone: boolean) {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: phone && query.includes('max-width: 1000px'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

describe('ReplyThread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetReplyPreviewCache();
    resetReplyCounts();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('shows a reply that is already loaded while the rest of the thread is fetching', () => {
    renderThread(
      threadStub({
        isLoadingRoot: true,
        branches: {
          POST_1: {
            parentId: 'POST_1',
            rawMetas: [],
            inheritedMetas: [],
            metas: [],
            posts: {},
            expanded: true,
            loading: true,
            loadingMore: false,
            hasMore: false,
            metasLoaded: false,
            bodiesLoaded: false,
            fetchedCount: 0,
          },
        },
      })
    );

    expect(screen.getByText('Top reply')).toBeTruthy();
  });

  it('opens nested replies when expand threads is on', () => {
    const thread = threadStub();
    renderThread(thread, vi.fn(), true);
    expect(thread.expand).toHaveBeenCalledWith('reply-a');
  });

  it('shows reply placeholders when the count is known and the replies are not loaded', () => {
    const thread = threadStub({
      branches: {
        POST_1: {
          parentId: 'POST_1',
          rawMetas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          inheritedMetas: [],
          metas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          posts: { 'reply-a': replyA },
          expanded: true,
          loading: false,
          loadingMore: false,
          hasMore: false,
          metasLoaded: true,
          bodiesLoaded: true,
          fetchedCount: 1,
        },
      },
      displayPosts: (parentId: string) =>
        parentId === 'POST_1' ? [replyA] : [],
    });

    renderThread(thread, vi.fn(), true);

    expect(screen.getByTestId('reply-skeleton-reply-a-0')).toBeInTheDocument();
    expect(
      screen.queryByTestId('show-replies-reply-a')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('loading-replies-reply-a')).toHaveTextContent(
      'Loading replies'
    );
    expect(thread.expand).toHaveBeenCalledWith('reply-a');
  });

  it('shows the hover comment on the thread before the search returns it', () => {
    rememberReplyPreviews('POST_1', [
      {
        identifier: 'reply-a',
        userName: 'bob',
        timestamp: 1,
        text: 'Top reply',
        isEncrypted: false,
        replies: [],
      },
    ]);
    renderThread(
      threadStub({
        branches: {},
        displayPosts: () => [],
        isLoadingRoot: true,
      })
    );

    expect(screen.getByText('Top reply')).toBeInTheDocument();
    expect(
      screen.queryByText('Be the first to reply to this post!')
    ).not.toBeInTheDocument();
  });

  it('shows a hover reply under the thread instead of a skeleton', () => {
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'reply-b',
        userName: 'IronFixXxeR',
        timestamp: 20,
        text: 'How quickly friends are cast aside.',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const thread = threadStub({
      branches: {
        POST_1: {
          parentId: 'POST_1',
          rawMetas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          inheritedMetas: [],
          metas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          posts: { 'reply-a': replyA },
          expanded: true,
          loading: false,
          loadingMore: false,
          hasMore: false,
          metasLoaded: true,
          bodiesLoaded: true,
          fetchedCount: 1,
        },
      },
      displayPosts: (parentId: string) =>
        parentId === 'POST_1' ? [replyA] : [],
    });

    renderThread(thread, vi.fn(), true);

    expect(
      screen.getByText('How quickly friends are cast aside.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('thread-children-reply-a')).toContainElement(
      screen.getByText('How quickly friends are cast aside.')
    );
    expect(
      screen.queryByTestId('reply-skeleton-reply-a-0')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('loading-replies-reply-a')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('hide-replies-reply-a')).toBeInTheDocument();
  });

  it('keeps a hover reply under its parent when the root list also contains it', () => {
    const looseChild: PostData = {
      data: {
        text: 'How quickly friends are cast aside.',
        timestamp: 2,
        name: 'IronFixXxeR',
      },
      qortalMetadata: {
        identifier: 'reply-b',
        name: 'IronFixXxeR',
        service: 'DOCUMENT',
        created: 2,
      } as PostData['qortalMetadata'],
    };
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'reply-b',
        userName: 'IronFixXxeR',
        timestamp: 20,
        text: 'How quickly friends are cast aside.',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const thread = threadStub({
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA, looseChild];
        return [];
      },
    });

    renderThread(thread, vi.fn(), true);

    expect(
      screen.getAllByText('How quickly friends are cast aside.')
    ).toHaveLength(1);
    expect(screen.getByTestId('thread-children-reply-a')).toContainElement(
      screen.getByText('How quickly friends are cast aside.')
    );
    expect(
      screen.queryByTestId('reply-skeleton-reply-a-0')
    ).not.toBeInTheDocument();
  });

  it('replaces an empty thread card with the hover text', () => {
    const blank: PostData = {
      data: { text: '', timestamp: 2, name: 'IronFixXxeR' },
      qortalMetadata: {
        identifier: 'reply-b',
        name: 'IronFixXxeR',
        service: 'DOCUMENT',
        created: 2,
      } as PostData['qortalMetadata'],
    };
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'reply-b',
        userName: 'IronFixXxeR',
        timestamp: 20,
        text: 'Look at what I have on SubWire',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const thread = threadStub({
      branches: {
        POST_1: {
          parentId: 'POST_1',
          rawMetas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          inheritedMetas: [],
          metas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          posts: { 'reply-a': replyA },
          expanded: true,
          loading: false,
          loadingMore: false,
          hasMore: false,
          metasLoaded: true,
          bodiesLoaded: true,
          fetchedCount: 1,
        },
        'reply-a': {
          parentId: 'reply-a',
          rawMetas: [
            { identifier: 'reply-b', name: 'IronFixXxeR', created: 2 },
          ],
          inheritedMetas: [],
          metas: [{ identifier: 'reply-b', name: 'IronFixXxeR', created: 2 }],
          posts: { 'reply-b': blank },
          expanded: true,
          loading: false,
          loadingMore: false,
          hasMore: false,
          metasLoaded: true,
          bodiesLoaded: false,
          fetchedCount: 1,
        },
      },
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA];
        if (parentId === 'reply-a') return [blank];
        return [];
      },
    });

    renderThread(thread, vi.fn(), true);

    expect(
      screen.getByText('Look at what I have on SubWire')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('reply-skeleton-reply-a-0')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('loading-replies-reply-a')
    ).not.toBeInTheDocument();
  });

  it('does not offer Hide reply when the loaded comment has no content', () => {
    const blank: PostData = {
      data: { text: '', timestamp: 2, name: 'carol' },
      qortalMetadata: {
        identifier: 'reply-b',
        name: 'carol',
        service: 'DOCUMENT',
        created: 2,
      } as PostData['qortalMetadata'],
    };
    const thread = threadStub({
      branches: {
        POST_1: {
          parentId: 'POST_1',
          rawMetas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          inheritedMetas: [],
          metas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          posts: { 'reply-a': replyA },
          expanded: true,
          loading: false,
          loadingMore: false,
          hasMore: false,
          metasLoaded: true,
          bodiesLoaded: true,
          fetchedCount: 1,
        },
        'reply-a': {
          parentId: 'reply-a',
          rawMetas: [{ identifier: 'reply-b', name: 'carol', created: 2 }],
          inheritedMetas: [],
          metas: [{ identifier: 'reply-b', name: 'carol', created: 2 }],
          posts: { 'reply-b': blank },
          expanded: true,
          loading: false,
          loadingMore: false,
          hasMore: false,
          metasLoaded: true,
          bodiesLoaded: true,
          fetchedCount: 1,
        },
      },
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA];
        if (parentId === 'reply-a') return [blank];
        return [];
      },
    });

    renderThread(thread, vi.fn(), true);

    expect(
      screen.queryByTestId('hide-replies-reply-a')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('loading-replies-reply-a')
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('reply-node-reply-b')).not.toBeInTheDocument();
  });

  it('shows nested indent and a Show N replies control', () => {
    renderThread(threadStub());

    expect(screen.getByTestId('reply-node-reply-a')).toBeInTheDocument();
    expect(screen.getByText('Top reply')).toBeInTheDocument();
    expect(screen.getByText('in-thread')).toBeInTheDocument();
    expect(screen.getByTestId('show-replies-reply-a')).toHaveTextContent(
      'Show 1 reply'
    );
    expect(screen.getByTestId('reply-count-reply-a')).toHaveTextContent('1');
    expect(screen.queryByText('Nested reply')).not.toBeInTheDocument();
  });

  it('counts replies nested under a reply in that reply number', () => {
    const thread = threadStub();
    thread.branches['reply-b'] = {
      parentId: 'reply-b',
      rawMetas: [{ identifier: 'reply-d', name: 'dave', created: 3 }],
      inheritedMetas: [],
      metas: [{ identifier: 'reply-d', name: 'dave', created: 3 }],
      posts: { 'reply-d': replyD },
      expanded: false,
      loading: false,
      loadingMore: false,
      hasMore: false,
      metasLoaded: true,
      bodiesLoaded: true,
      fetchedCount: 1,
    };

    renderThread(thread);

    expect(screen.getByTestId('reply-count-reply-a')).toHaveTextContent('2');
    expect(screen.getByTestId('show-replies-reply-a')).toHaveTextContent(
      'Show 2 replies'
    );
  });

  it('keeps fetched nested replies hidden while expand threads is off', () => {
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'reply-b',
        userName: 'alice',
        timestamp: 20,
        text: 'Nested reply',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const thread = threadStub();
    thread.branches['reply-a'].bodiesLoaded = true;
    thread.branches['reply-a'].expanded = false;

    renderThread(thread);

    expect(screen.queryByText('Nested reply')).not.toBeInTheDocument();
    expect(screen.getByTestId('show-replies-reply-a')).toBeInTheDocument();
  });

  it('highlights the focused reply after expand', () => {
    const thread = threadStub();
    thread.branches['reply-a'].expanded = true;
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        top: 344,
        height: 80,
        left: 0,
        right: 100,
        bottom: 424,
        width: 100,
        x: 0,
        y: 344,
        toJSON() {
          return {};
        },
      } as DOMRect);
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 768,
    });

    renderThread(thread);
    rect.mockRestore();

    expect(screen.getByTestId('reply-node-reply-b')).toBeInTheDocument();
    expect(screen.getByText('Nested reply')).toBeInTheDocument();
    expect(screen.getByTestId('reply-node-reply-b')).toHaveAttribute(
      'data-feed-return',
      'true'
    );
  });

  it('scrolls an off-screen reply while the thread is still loading', () => {
    const thread = threadStub({ isLoadingRoot: true });
    thread.branches.POST_1.bodiesLoaded = false;
    thread.branches.POST_1.loading = true;
    thread.branches['reply-a'].expanded = true;
    const intoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 900,
      height: 80,
      left: 0,
      right: 100,
      bottom: 980,
      width: 100,
      x: 0,
      y: 900,
      toJSON() {
        return {};
      },
    } as DOMRect);
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 768,
    });

    renderThread(thread);
    expect(screen.getByTestId('reply-node-reply-b')).toBeInTheDocument();
    expect(intoView).toHaveBeenCalled();
    intoView.mockRestore();
  });

  it('opens the post a nested reply quotes', async () => {
    const onPostClick = vi.fn();
    const store = createStore();
    const user = userEvent.setup();
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReplyThread
            rootId="POST_1"
            thread={threadStub()}
            focusId="reply-b"
            onNewReply={vi.fn()}
            onPostClick={onPostClick}
          />
        </ThemeProvider>
      </Provider>
    );

    const quoted = screen.getAllByRole('button', {
      name: 'Open quoted parent',
    });
    await user.click(quoted[0]);
    expect(onPostClick).toHaveBeenCalledWith('PARENT_1', 'simon', undefined);
  });

  it('does not navigate when a thread card is clicked', async () => {
    const onPostClick = vi.fn();
    const thread = threadStub();
    const { user } = renderThread(thread);

    await user.click(screen.getByRole('button', { name: 'Open reply-a' }));
    expect(onPostClick).not.toHaveBeenCalled();
    expect(thread.expand).toHaveBeenCalledWith('reply-a');
  });

  it('publishes a nested reply to the immediate parent, not the root', async () => {
    const { user, onNewReply } = renderThread(threadStub());

    await user.click(screen.getByRole('button', { name: 'Reply' }));
    expect(screen.getByPlaceholderText('Reply to @bob…')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Publish nested' }));
    expect(onNewReply).toHaveBeenCalledWith(
      'reply-a',
      'bob',
      { text: 'nested from torq', media: [] },
      undefined
    );
    expect(onNewReply).not.toHaveBeenCalledWith(
      'POST_1',
      expect.anything(),
      expect.anything(),
      expect.anything()
    );
  });

  it('renders a reply only once when it is listed under two parents', () => {
    const nested: PostData = {
      ...replyB,
      data: {
        ...replyB.data,
        location: { identifier: 'reply-a', name: 'bob', service: 'DOCUMENT' },
      },
    };
    const thread = threadStub({
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA, nested];
        if (parentId === 'reply-a') return [nested];
        return [];
      },
    });
    thread.branches['reply-a'].expanded = true;

    renderThread(thread);

    expect(screen.getAllByText('Nested reply')).toHaveLength(1);
    expect(screen.getAllByTestId('reply-node-reply-b')).toHaveLength(1);
    expect(screen.getByTestId('thread-children-reply-a')).toBeInTheDocument();
    expect(screen.getByTestId('hide-replies-reply-a')).toBeInTheDocument();
  });

  it('keeps nested replies when only their parent card re-renders', () => {
    const nested: PostData = {
      ...replyB,
      data: {
        ...replyB.data,
        location: { identifier: 'reply-a', name: 'bob', service: 'DOCUMENT' },
      },
    };
    const thread = threadStub({
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA];
        if (parentId === 'reply-a') return [nested];
        return [];
      },
    });
    thread.branches['reply-a'].expanded = true;
    renderThread(thread);
    expect(screen.getByTestId('reply-node-reply-b')).toBeInTheDocument();

    // Scrolling re-renders the reply cards, not the thread around them.
    act(() => viewport.set(false));
    act(() => viewport.set(true));

    expect(screen.getByTestId('reply-node-reply-b')).toBeInTheDocument();
    expect(screen.getByText('Nested reply')).toBeInTheDocument();
  });

  it('glides replies into view after the reader asks to show them', async () => {
    vi.mocked(glideRevealIntoView).mockClear();
    const closed = threadStub();
    const store = createStore();
    store.set(expandNestedRepliesAtom, false);
    const user = userEvent.setup();
    const view = (thread: UseConversationThreadResult) => (
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReplyThread rootId="POST_1" thread={thread} onNewReply={vi.fn()} />
        </ThemeProvider>
      </Provider>
    );
    const { rerender } = render(view(closed));

    await user.click(screen.getByTestId('show-replies-reply-a'));
    expect(closed.expand).toHaveBeenCalledWith('reply-a');

    const opened = threadStub();
    opened.branches['reply-a'].expanded = true;
    rerender(view(opened));

    await vi.waitFor(() => {
      expect(glideRevealIntoView).toHaveBeenCalledTimes(1);
    });
    const [first] = vi.mocked(glideRevealIntoView).mock.calls[0];
    expect(first.id).toBe('reply-reply-b');
  });

  it('glides shown replies into view with expand reply threads on', async () => {
    vi.mocked(glideRevealIntoView).mockClear();
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    const user = userEvent.setup();
    const view = (thread: UseConversationThreadResult) => (
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReplyThread rootId="POST_1" thread={thread} onNewReply={vi.fn()} />
        </ThemeProvider>
      </Provider>
    );
    const hidden = threadStub({ hiddenReplyIds: new Set(['reply-a']) });
    hidden.branches['reply-a'].expanded = false;
    const { rerender } = render(view(hidden));

    await user.click(screen.getByTestId('show-replies-reply-a'));
    expect(hidden.expand).toHaveBeenCalledWith('reply-a');

    const shown = threadStub({ hiddenReplyIds: new Set() });
    shown.branches['reply-a'].expanded = true;
    rerender(view(shown));

    await vi.waitFor(() => {
      expect(glideRevealIntoView).toHaveBeenCalledTimes(1);
    });
  });

  it('does not move the page when a thread opens by itself', async () => {
    vi.mocked(glideRevealIntoView).mockClear();
    const thread = threadStub();
    thread.branches['reply-a'].expanded = true;
    renderThread(thread);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(glideRevealIntoView).not.toHaveBeenCalled();
  });

  it('does not collapse a reply card while expand reply threads is on', async () => {
    const thread = threadStub();
    thread.branches['reply-a'].expanded = true;
    const { user } = renderThread(thread, vi.fn(), true);

    await user.click(screen.getByRole('button', { name: 'Open reply-a' }));

    expect(thread.collapse).not.toHaveBeenCalled();
    expect(screen.getByText('Nested reply')).toBeInTheDocument();
  });

  it('keeps hide replies clickable while expand reply threads is on', async () => {
    const thread = threadStub();
    thread.branches['reply-a'].expanded = true;
    const { user } = renderThread(thread, vi.fn(), true);

    const hide = screen.getByTestId('hide-replies-reply-a');
    expect(hide).toBeEnabled();
    await user.click(hide);
    expect(thread.collapse).toHaveBeenCalledWith('reply-a');
  });

  it('nests a duplicate child under its expanded parent instead of a hollow Hide control', () => {
    const thread = threadStub({
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA, replyD];
        if (parentId === 'reply-a') return [replyD];
        return [];
      },
    });
    thread.branches['reply-a'].expanded = true;

    renderThread(thread);

    expect(screen.getAllByText('Other top reply')).toHaveLength(1);
    expect(screen.getByTestId('thread-children-reply-a')).toBeInTheDocument();
    expect(screen.getByTestId('hide-replies-reply-a')).toBeInTheDocument();
  });

  it('keeps a main reply and its nested replies on the same rail color', () => {
    const thread = threadStub({
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA, replyD];
        if (parentId === 'reply-a') return [replyB];
        return [];
      },
    });
    thread.branches['reply-a'].expanded = true;

    renderThread(thread);

    const mainColor = screen
      .getByTestId('reply-node-reply-a')
      .getAttribute('data-rail-color');
    expect(mainColor).toBeTruthy();
    expect(screen.getByTestId('thread-connector-reply-b')).toHaveAttribute(
      'data-rail-color',
      mainColor
    );
    expect(screen.getByTestId('thread-connector-reply-b')).toHaveAttribute(
      'data-last-child',
      'true'
    );
    expect(screen.getByTestId('reply-node-reply-d')).not.toHaveAttribute(
      'data-rail-color',
      mainColor
    );
    expect(screen.getByTestId('reply-node-reply-b')).toHaveAttribute(
      'data-thread-depth',
      '1'
    );
  });

  it('stops indenting after the 4th reply and names the parent of a later sibling', () => {
    const chainPost = (id: string, name: string): PostData => ({
      data: { text: `Text of ${id}`, timestamp: 1, name },
      qortalMetadata: {
        identifier: id,
        name,
        service: 'DOCUMENT',
        created: 1,
      } as PostData['qortalMetadata'],
    });
    const children: Record<string, PostData[]> = {
      POST_1: [chainPost('c0', 'bob')],
      c0: [chainPost('c1', 'carol')],
      c1: [chainPost('c2', 'bob')],
      c2: [chainPost('c3', 'carol')],
      c3: [chainPost('c4', 'bob'), chainPost('c4b', 'dave')],
      c4: [chainPost('c5', 'carol')],
    };
    const branches: UseConversationThreadResult['branches'] = {};
    for (const [parentId, posts] of Object.entries(children)) {
      const metas = posts.map((post) => ({
        identifier: post.qortalMetadata.identifier,
        name: post.qortalMetadata.name,
        created: 1,
      }));
      branches[parentId] = {
        parentId,
        rawMetas: metas,
        inheritedMetas: [],
        metas,
        posts: Object.fromEntries(
          posts.map((post) => [post.qortalMetadata.identifier, post])
        ),
        expanded: true,
        loading: false,
        loadingMore: false,
        hasMore: false,
        metasLoaded: true,
        bodiesLoaded: true,
        fetchedCount: posts.length,
      };
    }

    renderThread(
      threadStub({
        branches,
        displayPosts: (parentId: string) => children[parentId] || [],
      })
    );

    expect(screen.getByTestId('thread-children-c1')).toHaveAttribute(
      'data-stem',
      'nested'
    );
    expect(screen.getByTestId('thread-children-c2')).toHaveAttribute(
      'data-stem',
      'nested'
    );
    expect(screen.getByTestId('reply-node-c3')).not.toHaveAttribute(
      'data-flat'
    );
    // The 5th reply and deeper keep the 4th reply's width.
    expect(screen.getByTestId('thread-children-c3')).toHaveAttribute(
      'data-stem',
      'flat'
    );
    expect(screen.getByTestId('thread-children-c4')).toHaveAttribute(
      'data-stem',
      'flat'
    );
    expect(screen.getByTestId('reply-node-c4')).toHaveAttribute('data-flat');
    expect(screen.getByTestId('reply-node-c5')).toHaveAttribute('data-flat');
    expect(screen.getByTestId('reply-node-c5')).toHaveAttribute(
      'data-thread-depth',
      '5'
    );
    // The first reply hangs off its parent's toggle; a later one names it.
    expect(screen.queryByTestId('reply-to-c4')).not.toBeInTheDocument();
    expect(screen.getByTestId('reply-to-c4b')).toHaveTextContent(
      'Replying to @carol'
    );
    // No rail runs through a capped row, so none is there to click.
    expect(
      screen
        .getByTestId('thread-connector-c4')
        .querySelector(':scope > button[aria-label="Hide replies"]')
    ).toBeNull();
    expect(
      screen
        .getByTestId('thread-connector-c3')
        .querySelector(':scope > button[aria-label="Hide replies"]')
    ).not.toBeNull();
  });

  it('closes the nested reply composer', async () => {
    const { user } = renderThread(threadStub());

    await user.click(screen.getByRole('button', { name: 'Reply' }));
    expect(screen.getByPlaceholderText('Reply to @bob…')).toBeInTheDocument();

    await user.click(screen.getByTestId('close-composer-reply-a'));
    expect(
      screen.queryByPlaceholderText('Reply to @bob…')
    ).not.toBeInTheDocument();
  });

  it('keeps a single card after a reply to a reply is published', () => {
    const optimistic = createOptimisticReply({
      parentId: 'reply-a',
      userName: 'Simon James',
      text: 'You can set price in QORT',
    });
    rememberReplyPreviews('reply-a', [
      {
        identifier: optimistic.id,
        userName: 'Simon James',
        timestamp: optimistic.timestamp,
        text: 'You can set price in QORT',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const published: PostData = {
      data: {
        text: 'You can set price in QORT',
        timestamp: optimistic.timestamp,
        name: 'Simon James',
        location: { name: 'bob', identifier: 'reply-a', service: 'DOCUMENT' },
      },
      qortalMetadata: {
        identifier: 'reply-real',
        name: 'Simon James',
        service: 'DOCUMENT',
        created: optimistic.timestamp,
      } as PostData['qortalMetadata'],
    };
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    store.set(
      optimisticRepliesAtom,
      confirmOptimisticReply([optimistic], optimistic.id, 'reply-real')
    );
    const base = threadStub();
    const thread = threadStub({
      branches: {
        ...base.branches,
        'reply-a': {
          ...base.branches['reply-a'],
          expanded: true,
          metas: [
            {
              identifier: 'reply-real',
              name: 'Simon James',
              created: optimistic.timestamp,
            },
          ],
          posts: { 'reply-real': published },
        },
      },
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA];
        if (parentId === 'reply-a') return [published];
        return [];
      },
    });

    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReplyThread
            rootId="POST_1"
            thread={thread}
            focusId={null}
            onNewReply={vi.fn()}
          />
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getAllByText('You can set price in QORT')).toHaveLength(1);
  });

  it('does not wait on a second reply when the temp id of a published reply is still listed', () => {
    const optimistic = createOptimisticReply({
      parentId: 'reply-a',
      userName: 'Simon James',
      text: 'ok, maybe assumes a little bit',
    });
    const published: PostData = {
      data: {
        text: 'ok, maybe assumes a little bit',
        timestamp: optimistic.timestamp,
        name: 'Simon James',
        location: { name: 'bob', identifier: 'reply-a', service: 'DOCUMENT' },
      },
      qortalMetadata: {
        identifier: 'reply-real',
        name: 'Simon James',
        service: 'DOCUMENT',
        created: optimistic.timestamp,
      } as PostData['qortalMetadata'],
    };
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    store.set(
      optimisticRepliesAtom,
      confirmOptimisticReply([optimistic], optimistic.id, 'reply-real')
    );
    const listed = [
      {
        identifier: 'reply-real',
        name: 'Simon James',
        created: optimistic.timestamp,
      },
      {
        identifier: optimistic.id,
        name: 'Simon James',
        created: optimistic.timestamp,
      },
    ];
    const base = threadStub();
    const thread = threadStub({
      branches: {
        ...base.branches,
        'reply-a': {
          ...base.branches['reply-a'],
          expanded: true,
          rawMetas: listed,
          metas: listed,
          posts: { 'reply-real': published },
        },
      },
      displayPosts: (parentId: string) => {
        if (parentId === 'POST_1') return [replyA];
        if (parentId === 'reply-a') return [published];
        return [];
      },
    });

    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReplyThread
            rootId="POST_1"
            thread={thread}
            focusId={null}
            onNewReply={vi.fn()}
          />
        </ThemeProvider>
      </Provider>
    );

    expect(
      screen.queryByTestId('reply-skeleton-reply-a-0')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('hide-replies-reply-a')).toHaveTextContent(
      'Hide reply'
    );
    expect(screen.getByTestId('reply-count-reply-a')).toHaveTextContent('1');
  });

  it('shows a recognized reply under its parent before the body is loaded', () => {
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    store.set(optimisticRepliesAtom, [
      createOptimisticReply({
        parentId: 'reply-a',
        userName: 'Simon James',
        text: 'LOL, I actually got the Mansioncoin stickers',
      }),
    ]);
    const base = threadStub();
    const thread = threadStub({
      branches: {
        ...base.branches,
        'reply-a': {
          ...base.branches['reply-a'],
          rawMetas: [],
          inheritedMetas: [],
          metas: [],
          posts: {},
          expanded: false,
          metasLoaded: true,
          bodiesLoaded: false,
          fetchedCount: 0,
        },
      },
      displayPosts: (parentId: string) =>
        parentId === 'POST_1' ? [replyA] : [],
    });

    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <ReplyThread
            rootId="POST_1"
            thread={thread}
            focusId={null}
            onNewReply={vi.fn()}
          />
        </ThemeProvider>
      </Provider>
    );

    expect(
      screen.getByText('LOL, I actually got the Mansioncoin stickers')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('reply-skeleton-reply-a-0')
    ).not.toBeInTheDocument();
  });

  it('fills a pending reply with hover text when the preview arrives', () => {
    const base = threadStub();
    const thread = threadStub({
      branches: {
        ...base.branches,
        'reply-a': {
          ...base.branches['reply-a'],
          rawMetas: [
            { identifier: 'reply-simon', name: 'Simon James', created: 4 },
          ],
          metas: [
            { identifier: 'reply-simon', name: 'Simon James', created: 4 },
          ],
          posts: {},
          expanded: true,
          metasLoaded: true,
          bodiesLoaded: false,
          fetchedCount: 0,
        },
      },
      displayPosts: (parentId: string) =>
        parentId === 'POST_1' ? [replyA] : [],
    });
    renderThread(thread, vi.fn(), true);

    expect(screen.getByTestId('reply-skeleton-reply-a-0')).toBeInTheDocument();

    act(() => {
      rememberReplyPreviews('reply-a', [
        {
          identifier: 'reply-simon',
          userName: 'Simon James',
          timestamp: 4,
          text: 'LOL, I actually got the Mansioncoin stickers',
          isEncrypted: false,
          replies: [],
        },
      ]);
    });

    expect(
      screen.getByText('LOL, I actually got the Mansioncoin stickers')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('reply-skeleton-reply-a-0')
    ).not.toBeInTheDocument();
  });

  function oneFetchedReply() {
    return threadStub({
      branches: {
        POST_1: {
          parentId: 'POST_1',
          rawMetas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          inheritedMetas: [],
          metas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
          posts: { 'reply-a': replyA },
          expanded: true,
          loading: false,
          loadingMore: false,
          hasMore: false,
          metasLoaded: true,
          bodiesLoaded: false,
          fetchedCount: 1,
        },
      },
      displayPosts: (parentId: string) =>
        parentId === 'POST_1' ? [replyA] : [],
    });
  }

  it('remembers replies loaded on the open post for the feed card', () => {
    renderThread(oneFetchedReply());
    expect(screen.getByText('Top reply')).toBeInTheDocument();
    expect(peekReplyCount('POST_1')?.count).toBe(1);
  });

  it('shows a ghost post for each reply still unfetched', () => {
    const restore = phoneMedia(true);
    publishReplyCount('POST_1', {
      count: 3,
      directCount: 3,
      settled: false,
    });
    try {
      renderThread(oneFetchedReply());
      expect(screen.getByText('Top reply')).toBeInTheDocument();
      // Three replies, one shown: two ghosts hold the others' places.
      const ghosts = screen.getByTestId('ghost-replies');
      expect(ghosts.children).toHaveLength(2);
      expect(
        screen.getByText('Top reply').compareDocumentPosition(ghosts) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    } finally {
      restore();
    }
  });

  it('shows ghost posts on desktop for listed replies whose text is still loading', () => {
    const restore = phoneMedia(false);
    try {
      renderThread(
        threadStub({
          branches: {
            POST_1: {
              parentId: 'POST_1',
              rawMetas: [
                { identifier: 'reply-a', name: 'bob', created: 1 },
                { identifier: 'reply-x', name: 'dan', created: 2 },
                { identifier: 'reply-y', name: 'eve', created: 3 },
              ],
              inheritedMetas: [],
              metas: [
                { identifier: 'reply-a', name: 'bob', created: 1 },
                { identifier: 'reply-x', name: 'dan', created: 2 },
                { identifier: 'reply-y', name: 'eve', created: 3 },
              ],
              posts: { 'reply-a': replyA },
              expanded: true,
              loading: false,
              loadingMore: false,
              hasMore: false,
              metasLoaded: true,
              bodiesLoaded: true,
              fetchedCount: 1,
            },
          },
          displayPosts: (parentId: string) =>
            parentId === 'POST_1' ? [replyA] : [],
        })
      );
      expect(screen.getByText('Top reply')).toBeInTheDocument();
      expect(screen.getByTestId('ghost-replies').children).toHaveLength(2);
    } finally {
      restore();
    }
  });

  it('drops ghost posts for listed replies that never arrive', () => {
    vi.useFakeTimers();
    const restore = phoneMedia(false);
    try {
      renderThread(
        threadStub({
          branches: {
            POST_1: {
              parentId: 'POST_1',
              rawMetas: [
                { identifier: 'reply-a', name: 'bob', created: 1 },
                { identifier: 'reply-gone', name: 'dan', created: 2 },
              ],
              inheritedMetas: [],
              metas: [
                { identifier: 'reply-a', name: 'bob', created: 1 },
                { identifier: 'reply-gone', name: 'dan', created: 2 },
              ],
              posts: { 'reply-a': replyA },
              expanded: true,
              loading: false,
              loadingMore: false,
              hasMore: false,
              metasLoaded: true,
              bodiesLoaded: true,
              fetchedCount: 1,
            },
          },
          displayPosts: (parentId: string) =>
            parentId === 'POST_1' ? [replyA] : [],
        })
      );
      expect(screen.getByTestId('ghost-replies')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(12_000);
      });
      expect(screen.queryByTestId('ghost-replies')).toBeNull();
      expect(screen.getByText('Top reply')).toBeInTheDocument();
    } finally {
      restore();
      vi.useRealTimers();
    }
  });

  it('shows a ghost post instead of a spinner while the first replies load', () => {
    renderThread(
      threadStub({
        branches: {
          POST_1: {
            parentId: 'POST_1',
            rawMetas: [],
            inheritedMetas: [],
            metas: [],
            posts: {},
            expanded: true,
            loading: true,
            loadingMore: false,
            hasMore: false,
            metasLoaded: false,
            bodiesLoaded: false,
            fetchedCount: 0,
          },
        },
        displayPosts: () => [],
        isLoadingRoot: true,
        loadedCardCount: 0,
      })
    );
    expect(screen.getByTestId('ghost-replies').children).toHaveLength(1);
    expect(
      screen.queryByText('Be the first to reply to this post!')
    ).toBeNull();
  });

  it('shows a ghost in place of a reply whose body is still coming, and drops an empty one', () => {
    const unread = (identifier: string, name: string, created: number) =>
      ({
        data: pendingReplyBody(),
        qortalMetadata: { identifier, name, service: 'DOCUMENT', created },
      }) as unknown as PostData;
    const empty = {
      data: {},
      qortalMetadata: {
        identifier: 'reply-gone',
        name: 'eve',
        service: 'DOCUMENT',
        created: 3,
      },
    } as unknown as PostData;
    const metas = [
      { identifier: 'reply-a', name: 'bob', created: 1 },
      { identifier: 'reply-slow', name: 'dan', created: 2 },
      { identifier: 'reply-gone', name: 'eve', created: 3 },
    ];
    const posts = [replyA, unread('reply-slow', 'dan', 2), empty];
    renderThread(
      threadStub({
        branches: {
          POST_1: {
            parentId: 'POST_1',
            rawMetas: metas,
            inheritedMetas: [],
            metas,
            posts: Object.fromEntries(
              posts.map((post) => [post.qortalMetadata.identifier, post])
            ),
            expanded: true,
            loading: false,
            loadingMore: false,
            hasMore: false,
            metasLoaded: true,
            bodiesLoaded: true,
            fetchedCount: 3,
          },
        },
        displayPosts: (parentId: string) =>
          parentId === 'POST_1' ? posts : [],
      })
    );

    const ghost = screen.getByTestId('ghost-reply-reply-slow');
    expect(ghost).toHaveAttribute('aria-busy', 'true');
    expect(
      screen.getByText('Top reply').compareDocumentPosition(ghost) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    // Neither shows as a blank card.
    expect(screen.queryByTestId('reply-count-reply-slow')).toBeNull();
    expect(screen.queryByTestId('reply-count-reply-gone')).toBeNull();
    expect(screen.queryByTestId('ghost-reply-reply-gone')).toBeNull();
  });

  it('shows no ghost posts once every known reply card is in', () => {
    const restore = phoneMedia(true);
    publishReplyCount('POST_1', {
      count: 1,
      directCount: 1,
      settled: true,
    });
    try {
      renderThread(
        threadStub({
          branches: {
            POST_1: {
              parentId: 'POST_1',
              rawMetas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
              inheritedMetas: [],
              metas: [{ identifier: 'reply-a', name: 'bob', created: 1 }],
              posts: { 'reply-a': replyA },
              expanded: true,
              loading: false,
              loadingMore: false,
              hasMore: false,
              metasLoaded: true,
              bodiesLoaded: true,
              fetchedCount: 1,
            },
          },
          displayPosts: (parentId: string) =>
            parentId === 'POST_1' ? [replyA] : [],
        })
      );
      expect(screen.getByText('Top reply')).toBeInTheDocument();
      expect(screen.queryByTestId('ghost-replies')).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });
});
