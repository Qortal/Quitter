import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import type { SuperLiker } from '../../utils/superLikes';

const likeState = vi.hoisted(() => ({ count: 0, hasLiked: false }));
const superState = vi.hoisted(() => ({
  supporters: [] as SuperLiker[],
  total: 0,
  viewerSuperLiked: false,
}));

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  formatTimestamp: () => '1h',
  VideoPlayer: () => null,
  Service: {},
  QortalMetadata: {},
  useBlockedNames: () => ({ addToBlockedList: vi.fn() }),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock('../../hooks/useSuperLikes', () => ({
  useSuperLikes: () => ({ ...superState, loaded: true }),
  useSuperLikeShine: () => false,
  useSuperLikeMessages:
    () =>
    (record: { message?: string }): string | undefined =>
      record.message,
  useSendSuperLike: () => ({
    send: vi.fn(),
    unfinishedByPost: {},
    forgetUnfinished: vi.fn(),
  }),
  usableUnfinished: () => undefined,
}));
vi.mock('../../hooks/useReplies', () => ({
  useReplies: () => ({ count: 0, users: [], isLoading: false }),
}));
vi.mock('../../hooks/useReplyThread', () => ({
  useReplyThread: () => ({ comments: [], ready: true, isLoading: false }),
}));
vi.mock('../../hooks/useReposts', () => ({
  useReposts: () => ({ count: 0, users: [], isLoading: false }),
}));
vi.mock('../../hooks/useHasReposted', () => ({
  useHasReposted: () => ({ hasReposted: false, isLoading: false }),
}));
vi.mock('../../hooks/useHasLiked', () => ({
  useHasLiked: () => ({ hasLiked: likeState.hasLiked, isLoading: false }),
}));
vi.mock('../../hooks/useLikes', () => ({
  useLikes: () => ({ count: likeState.count, likers: [], isLoading: false }),
}));
vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));
vi.mock('../../hooks/useParentPost', () => ({
  useParentPost: () => ({ parentPost: null, isLoadingParent: false }),
}));
vi.mock('../../hooks/useIntersectionObserver', () => ({
  useIntersectionObserver: () => true,
}));
vi.mock('../../hooks/useBlockedNames', () => ({
  useBlockedNames: () => ({
    blockedNames: new Set(),
    isLoading: false,
    error: null,
    hasFetched: true,
    refetch: vi.fn(),
  }),
}));

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, type PostData } from '../../components/Post';

function renderPost(
  author: string,
  authName: string,
  extra: Partial<PostData['data']> = {}
) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName }) as unknown as ReturnType<typeof useGlobal>
  );
  const post: PostData = {
    data: { text: 'Hello', timestamp: 1, name: author, ...extra },
    qortalMetadata: {
      identifier: 'POST_1',
      name: author,
      service: 'DOCUMENT',
      created: 1,
    } as PostData['qortalMetadata'],
  };
  const Wrapper = jotaiWrapper(
    createTestStore([[bookmarksLoadedForAtom, authName]])
  );
  const view = render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Post post={post} />
      </ThemeProvider>
    </Wrapper>
  );
  return {
    ...view,
    card: view.container.querySelector('[data-torq-post-card]') as HTMLElement,
  };
}

const bob: SuperLiker = {
  name: 'bob',
  emoji: '🔥',
  total: 15,
  count: 2,
  latest: 2,
  pending: false,
  superLikes: [],
};

beforeEach(() => {
  likeState.count = 0;
  likeState.hasLiked = false;
  superState.supporters = [];
  superState.total = 0;
  superState.viewerSuperLiked = false;
});

describe('SuperLikes on a post', () => {
  it('offers SuperLike only once you have liked the post', () => {
    const { rerender } = renderPost('bob', 'alice');
    expect(screen.queryByTestId('superlike-button')).toBeNull();

    likeState.count = 1;
    likeState.hasLiked = true;
    rerender(<></>);
    renderPost('bob', 'alice');
    expect(
      screen.getByRole('button', { name: 'SuperLike' })
    ).toBeInTheDocument();
  });

  it('never offers SuperLike on your own post', () => {
    likeState.count = 3;
    likeState.hasLiked = true;
    renderPost('alice', 'alice');
    expect(screen.queryByTestId('superlike-button')).toBeNull();
  });

  it('never offers SuperLike on a private group post', () => {
    likeState.hasLiked = true;
    renderPost('bob', 'alice', { groupId: 7 } as Partial<PostData['data']>);
    expect(screen.queryByTestId('superlike-button')).toBeNull();
  });

  it('keeps the button, filled, once you have SuperLiked, even without the like', () => {
    superState.supporters = [{ ...bob, name: 'alice' }];
    superState.total = 15;
    superState.viewerSuperLiked = true;
    renderPost('bob', 'alice');
    expect(
      screen.getByRole('button', { name: 'SuperLike again' })
    ).toHaveAttribute('data-active');
  });

  it('frames a SuperLiked post in gold and shows who SuperLiked it', () => {
    superState.supporters = [
      bob,
      { ...bob, name: 'carol', emoji: '🚀', total: 1, count: 1 },
    ];
    superState.total = 16;
    const { card } = renderPost('dave', 'alice');

    expect(card).toHaveAttribute('data-superliked');
    const row = screen.getByTestId('superlikers');
    expect(within(row).getAllByTestId('superliker')).toHaveLength(2);
    expect(
      within(row).getByRole('button', {
        name: 'bob SuperLiked 🔥, 15 QORT · 2 SuperLikes',
      })
    ).toBeInTheDocument();
    expect(within(row).getByTestId('superlike-total')).toHaveTextContent(
      '16 QORT'
    );
  });

  it('has no frame or row while nobody has SuperLiked it', () => {
    const { card } = renderPost('dave', 'alice');
    expect(card).not.toHaveAttribute('data-superliked');
    expect(screen.queryByTestId('superlikers')).toBeNull();
  });

  it('opens the SuperLike sheet with the heart chosen', async () => {
    likeState.hasLiked = true;
    renderPost('bob', 'alice');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'SuperLike' }));
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('To bob')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '❤️' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    fireEvent.click(within(dialog).getByRole('radio', { name: '🔥' }));
    expect(within(dialog).getByRole('radio', { name: '🔥' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(
      within(dialog).getByRole('button', { name: /SuperLike · 5 QORT/ })
    ).toBeEnabled();
  }, 15_000);

  describe('a reply that carries a SuperLike', () => {
    const SIG = 'A'.repeat(20) + '1'.repeat(40) + 'b'.repeat(28);
    const reply = {
      text: 'Loved this, thank you!',
      location: { name: 'dave', identifier: 'POST_0', service: 'DOCUMENT' },
      superLike: { signature: SIG, emoji: '🔥', amount: 10 },
    } as Partial<PostData['data']>;

    it('shows the SuperLike above the reply once its payment checks out', () => {
      superState.supporters = [
        {
          ...bob,
          superLikes: [
            {
              name: 'bob',
              identifier: 'sl-1',
              postId: 'POST_0',
              author: 'dave',
              signature: SIG,
              emoji: '🔥',
              created: 1,
              amount: 10,
            },
          ],
        },
      ];
      const { card } = renderPost('bob', 'alice', reply);

      expect(card).toHaveAttribute('data-superlike-reply');
      expect(
        screen.getByLabelText('SuperLike 🔥, 10 QORT to dave')
      ).toBeInTheDocument();
      expect(screen.getByText('Loved this, thank you!')).toBeInTheDocument();
    });

    it('is an ordinary reply when the post has no such SuperLike', () => {
      const { card } = renderPost('bob', 'alice', reply);
      expect(card).not.toHaveAttribute('data-superlike-reply');
      expect(screen.queryByTestId('superlike-reply-badge')).toBeNull();
    });
  });
});
