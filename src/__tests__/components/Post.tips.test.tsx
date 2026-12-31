import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import type { SuperLiker } from '../../utils/superLikes';
import { resetChainPaymentCaches } from '../../utils/chainPayments';
import { resetTqc1TipCaches } from '../../utils/tqc1Tips';

const likeState = vi.hoisted(() => ({ count: 0, hasLiked: false }));
const superState = vi.hoisted(() => ({
  supporters: [] as SuperLiker[],
  total: 0,
  viewerSuperLiked: false,
}));

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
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

const SIGNATURE =
  '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';
/** A comment in the thread of a post by Simon James, shown as a reply. */
const REPLY_ID = 'tqc1-13e0162893117490-0-tttttttttttt';
const CREATED = Date.now() - 60_000;

function renderPost(
  author: string,
  authName: string,
  extra: Partial<PostData['data']> = {}
) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName }) as unknown as ReturnType<typeof useGlobal>
  );
  const post: PostData = {
    data: { text: 'Hello', timestamp: CREATED, name: author, ...extra },
    qortalMetadata: {
      identifier: REPLY_ID,
      name: author,
      service: 'COMMENT',
      created: CREATED,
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

let payments: Record<string, unknown> = {};
const json = (value: unknown) => new Response(JSON.stringify(value));

beforeEach(() => {
  likeState.count = 0;
  likeState.hasLiked = false;
  superState.supporters = [];
  resetChainPaymentCaches();
  resetTqc1TipCaches();
  payments = {
    [SIGNATURE]: {
      type: 'PAYMENT',
      signature: SIGNATURE,
      creatorAddress: 'Q-owner-of-bob',
      recipient: 'Q-owner-of-Simon James',
      amount: '5',
      timestamp: CREATED - 30_000,
      blockHeight: 1_900_000,
    },
  };
  // The claim searches find nothing more: the comment's own check stands.
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi.fn(
    async () => []
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/names/')) {
        const name = decodeURIComponent(url.slice('/names/'.length));
        return json({ name, owner: `Q-owner-of-${name}` });
      }
      if (url.startsWith('/transactions/signature/')) {
        const found = payments[decodeURIComponent(url.split('/').pop() || '')];
        return found ? json(found) : new Response('', { status: 404 });
      }
      return new Response('', { status: 404 });
    })
  );
});

afterEach(() => {
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
  vi.unstubAllGlobals();
});

describe('a tipped comment shown as a reply', () => {
  const reply = {
    text: 'Thanks for this one!',
    location: {
      name: 'Simon James',
      identifier: 'POST_0',
      service: 'DOCUMENT',
    },
    tip: { signature: SIGNATURE, amount: 5, publisher: 'Simon James' },
  } as Partial<PostData['data']>;

  it('shows the tip above the reply once its payment checks out', async () => {
    const { card } = renderPost('bob', 'alice', reply);
    const badge = await screen.findByTestId('tqc1-tip-badge');
    await waitFor(() => expect(badge).toHaveAttribute('data-tip-state', 'ok'));
    expect(badge).toHaveAccessibleName('Tipped 5 QORT');
    expect(card).toHaveAttribute('data-tip-reply');
    // Tips aren't SuperLikes.
    expect(card).not.toHaveAttribute('data-superlike-reply');
    expect(screen.getByText('Thanks for this one!')).toBeInTheDocument();
  });

  it('shows a muted badge while the payment is not in a block', async () => {
    payments[SIGNATURE] = {
      ...(payments[SIGNATURE] as object),
      blockHeight: undefined,
    };
    const { card } = renderPost('bob', 'alice', reply);
    const badge = await screen.findByTestId('tqc1-tip-badge');
    expect(badge).toHaveAttribute('data-tip-state', 'checking');
    expect(card).not.toHaveAttribute('data-tip-reply');
  });

  it('is an ordinary reply when the payment went to someone else', async () => {
    payments[SIGNATURE] = {
      ...(payments[SIGNATURE] as object),
      recipient: 'Q-someone-else',
    };
    const { card } = renderPost('bob', 'alice', reply);
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(([url]) =>
            String(url).startsWith('/transactions/signature/')
          )
      ).toBe(true)
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('tqc1-tip-badge')).toBeNull();
    expect(card).not.toHaveAttribute('data-tip-reply');
  });
});
