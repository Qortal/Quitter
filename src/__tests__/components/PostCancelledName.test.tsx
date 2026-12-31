import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  formatTimestamp: () => '1h',
  VideoPlayer: () => null,
  Service: {},
  QortalMetadata: {},
  useBlockedNames: () => ({ addToBlockedList: vi.fn() }),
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
import { Post, PostData } from '../../components/Post';
import { NAME_CANCEL_MARK } from '../../utils/mentionSearch';

const cancelledName = `bob${NAME_CANCEL_MARK}`;

const samplePost: PostData = {
  data: { text: `hello @${cancelledName}`, timestamp: 1, name: cancelledName },
  qortalMetadata: {
    identifier: 'POST_1',
    name: cancelledName,
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

describe('Post cancelled name', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
  });

  it('shows the author name crossed out in red on the post', () => {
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

    const cancelled = screen.getAllByText((_, element) => {
      return element?.getAttribute('data-cancelled-name') === 'true';
    });
    expect(cancelled.length).toBeGreaterThan(0);
    expect(cancelled.some((node) => node.textContent?.includes(cancelledName))).toBe(
      true
    );
  });
});
