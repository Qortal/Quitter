import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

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

vi.mock('../../hooks/useReplies', () => ({
  useReplies: vi.fn(() => ({ count: 0, users: [], isLoading: false })),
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
  useLikes: () => ({ count: 0, likers: [], isLoading: false }),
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
vi.mock('../../utils/tqc1Qdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/tqc1Qdn')>()),
  countTqc1Comments: vi.fn(async () => 4),
  onTqc1ThreadChange: () => () => {},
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
import { resetSubwirePreviewCache } from '../../utils/subwireLinks';
import { countTqc1Comments } from '../../utils/tqc1Qdn';
import { useReplies } from '../../hooks/useReplies';
import { Post, PostData } from '../../components/Post';

const publicationLink =
  'qortal://APP/SubWire/publication/JonahQ/7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1';

// The article's Torq Standard thread, as SubWire's "Share to Torq" names it.
const SUBJECT =
  'DOCUMENT:jonahq\n7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1';

const samplePost: PostData = {
  data: {
    text: `Read this ${publicationLink} tonight`,
    timestamp: 1,
    name: 'bob',
  },
  qortalMetadata: {
    identifier: 'POST_1',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

describe('Post SubWire article embed', () => {
  const qortalRequestMock = vi.fn();

  beforeEach(() => {
    resetSubwirePreviewCache();
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
    qortalRequestMock.mockResolvedValue({
      title: 'Why Qortal Matters',
      subtitle: 'A short deck',
      name: 'JonahQ',
      timestamp: 1_700_000_000_000,
    });
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('hides the raw SubWire URL and shows the article card', async () => {
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={samplePost} />
        </ThemeProvider>
      </Wrapper>
    );

    expect(screen.queryByText(publicationLink)).not.toBeInTheDocument();
    expect(screen.getByText(/Read this/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Why Qortal Matters')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Read article' })).toBeInTheDocument();
  });

  function renderPost(post: PostData) {
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={post} />
        </ThemeProvider>
      </Wrapper>
    );
  }

  it('brings the article’s conversation in by itself', async () => {
    renderPost(samplePost);
    expect(
      await screen.findByText('Why Qortal Matters', {}, { timeout: 5000 })
    ).toBeInTheDocument();
    // The post's replies are the article's comments, as if it named them.
    await waitFor(() =>
      expect(vi.mocked(useReplies).mock.lastCall?.[3]).toBe(SUBJECT)
    );
    expect(screen.queryByTestId('tqc1-comments-button')).toBeNull();
  });

  it('keeps the comments on the card when the writer left them out', async () => {
    renderPost({
      ...samplePost,
      data: { ...samplePost.data, conversation: null } as PostData['data'],
    });
    const pill = await screen.findByTestId(
      'tqc1-comments-button',
      {},
      { timeout: 5000 }
    );
    await waitFor(() => expect(pill).toHaveAccessibleName('Open 4 comments'));
    expect(countTqc1Comments).toHaveBeenCalledWith(SUBJECT);
    expect(vi.mocked(useReplies).mock.lastCall?.[3]).toBe('');
  });

  it('leaves them to a post that carries the article’s conversation', async () => {
    renderPost({
      ...samplePost,
      data: {
        ...samplePost.data,
        conversation: { subject: SUBJECT, publisher: 'JonahQ' },
      } as PostData['data'],
    });
    expect(
      await screen.findByText('Why Qortal Matters', {}, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('tqc1-comments-button')).toBeNull();
    expect(countTqc1Comments).not.toHaveBeenCalledWith(SUBJECT);
  });
});
