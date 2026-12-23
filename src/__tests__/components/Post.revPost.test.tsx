import type { MouseEvent } from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  formatTimestamp: () => '1h',
  VideoPlayer: () => null,
  useResourceStatus: () => ({ status: 'INITIAL', downloadResource: vi.fn() }),
  Service: {},
  QortalMetadata: {},
  useBlockedNames: () => ({ addToBlockedList: vi.fn() }),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  EnumCollisionStrength: { HIGH: 14 },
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
  useHasLiked: () => ({ hasLiked: false, isLoading: false }),
}));
vi.mock('../../hooks/useLikes', () => ({
  useLikes: vi.fn((identifier: string) => ({
    count: identifier === 'revA' ? 5 : 0,
    likers: [],
    isLoading: false,
  })),
}));
vi.mock('../../hooks/useRevReplies', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../hooks/useRevReplies')>()),
  useRevReplies: vi.fn((rev: { identifier: string } | null) => ({
    count: rev?.identifier === 'revA' ? 3 : null,
    replies: null,
    loading: false,
    failed: false,
    reload: vi.fn(),
    send: vi.fn(),
    remove: vi.fn(),
  })),
}));
vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: vi.fn(() => ({ videosWithMetadata: [], isLoading: false })),
}));
vi.mock('../../hooks/useParentPost', () => ({
  useParentPost: vi.fn(() => ({ parentPost: null, isLoadingParent: false })),
}));
vi.mock('../../hooks/useIntersectionObserver', () => ({
  useIntersectionObserver: () => true,
}));
vi.mock('../../components/LazyImage', () => ({
  LazyImage: ({
    src,
    alt,
    onClick,
  }: {
    src: string;
    alt: string;
    onClick?: (event: MouseEvent) => void;
  }) => <img src={src} alt={alt} onClick={onClick} />,
}));

vi.mock('../../utils/pdfJsHub', () => ({
  prefetchPdfJsWorker: vi.fn(),
  loadPdfJs: vi.fn(),
  ensurePdfjsMainThreadHandler: vi.fn(),
  resetPdfjsMainThreadHandlerCache: vi.fn(),
  copyPdfBytes: (buffer: ArrayBuffer) => new Uint8Array(buffer),
}));

vi.mock('../../utils/qtubeStats', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/qtubeStats')>()),
  loadQTubeVideoStats: vi.fn(async () => ({
    likes: 12,
    likers: [],
    likesCapped: false,
    superLikes: 2,
    superLikeQort: 25,
    superLikers: [],
    viewerLiked: false,
    likeIdentifier: 'LIKEHASHxxxxxxxxxxxx',
  })),
  publishQTubeLike: vi.fn(async () => undefined),
}));

vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  fetchRevDocument: vi.fn(async () => null),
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
import { useParentPost } from '../../hooks/useParentPost';
import { useVideoMetadata } from '../../hooks/useVideoMetadata';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, PostData } from '../../components/Post';
import { useLikes } from '../../hooks/useLikes';
import { useRevReplies } from '../../hooks/useRevReplies';
import { revViewerAtom } from '../../state/global/revs';

import { resetRevArchives } from '../../hooks/useUserRevArchive';

const SHARED = new Date(2026, 11, 6, 12, 0).getTime();
const PHOTO_LINK = 'qortal://use-embed/IMAGE?name=bob&identifier=revA_m';
const REV_LINK = 'qortal://APP/Torq/rev/bob/revA';
const revs = [
  {
    name: 'bob',
    identifier: 'revA',
    createdAt: SHARED - 60_000,
    type: 'image',
  },
  {
    name: 'bob',
    identifier: 'revB',
    createdAt: SHARED - 30_000,
    type: 'video',
    durationMs: 8000,
  },
];
const videos = [
  {
    identifier: 'torq_revpost_AAAA1111',
    service: 'DOCUMENT',
    name: 'bob',
    mimeType: 'video/mp4',
    source: 'rev' as const,
  },
];

function renderPost(data: Partial<PostData['data']>) {
  vi.mocked(useGlobal).mockReturnValue(makeGlobalMock() as any);
  const store = createTestStore([[bookmarksLoadedForAtom, true]]);
  const Wrapper = jotaiWrapper(store);
  const post: PostData = {
    data: {
      text: `A day out\n${PHOTO_LINK}\n${REV_LINK}`,
      timestamp: SHARED,
      name: 'bob',
      ...data,
    } as PostData['data'],
    qortalMetadata: {
      identifier: 'POST_REV_1',
      name: 'bob',
      service: 'DOCUMENT',
      created: SHARED,
    } as any,
  };
  const view = render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Post post={post} onClick={vi.fn()} />
      </ThemeProvider>
    </Wrapper>
  );
  return { ...view, store };
}

describe('a Rev post in the feed', () => {
  beforeEach(() => {
    resetRevArchives();
    vi.mocked(useParentPost).mockReturnValue({
      parentPost: null,
      parentName: '',
      isLoadingParent: false,
    });
    vi.mocked(useVideoMetadata).mockReset();
    vi.mocked(useVideoMetadata).mockReturnValue({
      videosWithMetadata: [],
      isLoading: false,
    } as any);
  });

  it('shows its Revs in gold under the share date, and nothing twice', async () => {
    const { container } = renderPost({ revs, videos } as any);
    expect(screen.getByTestId('rev-post-ribbon')).toHaveTextContent(
      /2 Revs shared on .*2026/
    );
    expect(screen.getByTestId('rev-post-block')).toBeInTheDocument();
    expect(screen.getAllByTestId('rev-post-tile')).toHaveLength(2);
    expect(container.querySelector('[data-torq-post-card]')).toHaveAttribute(
      'data-rev-post'
    );
    // The Rev's link isn't a card as well, nor its photo a photo, nor its
    // video a player.
    expect(screen.queryByTestId('rev-share-card')).toBeNull();
    expect(container.querySelector('img[src*="revA_m"]')).toBeNull();
    const calls = vi.mocked(useVideoMetadata).mock.calls;
    const asked = calls[calls.length - 1]?.[0];
    expect(asked ?? []).toEqual([]);
    // Their links stay out of the words.
    expect(screen.getByText('A day out')).toBeInTheDocument();
    expect(container.textContent).not.toContain('qortal://');
    await waitFor(() =>
      expect(screen.getAllByText("This Rev isn't available")).toHaveLength(2)
    );
  });

  it('is the Rev when it holds only one Rev: its likes and replies are the Rev’s', () => {
    const { store } = renderPost({
      revs: [revs[0]],
      text: `${PHOTO_LINK}\n\n${REV_LINK}`,
    } as Partial<PostData['data']>);
    const likesAsked = vi.mocked(useLikes).mock.calls.map((call) => call[0]);
    expect(likesAsked).toContain('revA');
    expect(likesAsked).not.toContain('POST_REV_1');
    const actions = document.querySelector('[data-post-actions]')!;
    expect(actions).toHaveTextContent('3');
    expect(actions).toHaveTextContent('5');

    // The replies button opens the Rev's replies in the player.
    const reply = screen
      .getByTestId('ChatBubbleOutlineIcon')
      .closest('button')!;
    fireEvent.click(reply);
    expect(store.get(revViewerAtom)).toMatchObject({
      people: [{ name: 'bob', revs: [{ identifier: 'revA' }] }],
      startIdentifier: 'revA',
      openSheet: { tab: 'replies', focus: true },
    });
  });

  it('lists the Rev’s replies above its replies button when the mouse rests there', async () => {
    await import('../../components/revs/RevPeek');
    const { store } = renderPost({
      revs: [revs[0]],
      text: `${PHOTO_LINK}\n\n${REV_LINK}`,
    } as Partial<PostData['data']>);
    const reply = screen
      .getByTestId('ChatBubbleOutlineIcon')
      .closest('button')!;
    // Nothing is fetched until it opens.
    expect(vi.mocked(useRevReplies).mock.lastCall?.[1]).toBe(false);
    fireEvent.pointerEnter(reply, { pointerType: 'mouse' });
    const panel = await screen.findByTestId('rev-peek-replies');
    expect(panel).toHaveTextContent('3 replies');
    expect(vi.mocked(useRevReplies).mock.lastCall).toEqual([
      { name: 'bob', identifier: 'revA' },
      true,
    ]);
    // The player isn't opened by resting there.
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it('keeps a finger’s tap for the player, with no list', async () => {
    renderPost({
      revs: [revs[0]],
      text: `${PHOTO_LINK}\n\n${REV_LINK}`,
    } as Partial<PostData['data']>);
    const reply = screen
      .getByTestId('ChatBubbleOutlineIcon')
      .closest('button')!;
    fireEvent.pointerEnter(reply, { pointerType: 'touch' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByTestId('rev-peek-replies')).toBeNull();
  });

  it('stays a post of its own with words of its own', () => {
    vi.mocked(useLikes).mockClear();
    renderPost({ revs: [revs[0]] } as Partial<PostData['data']>);
    const likesAsked = vi.mocked(useLikes).mock.calls.map((call) => call[0]);
    expect(likesAsked).toContain('POST_REV_1');
    expect(likesAsked).not.toContain('revA');
  });

  it('is a plain post when its Revs aren’t its author’s', () => {
    renderPost({
      revs: revs.map((rev) => ({ ...rev, name: 'mallory' })),
      text: 'Not mine',
    } as any);
    expect(screen.queryByTestId('rev-post-ribbon')).toBeNull();
    expect(screen.queryByTestId('rev-post-block')).toBeNull();
  });
});
