import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
import { resetGroupMetadataCache } from '../../utils/groupMetadata';
import { stubImageLoading } from '../../test/fakeImage';
import { Post, PostData } from '../../components/Post';

const samplePost: PostData = {
  data: {
    text: 'Come join qortal://use-group/action-join/groupid-1143 tonight',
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

describe('Post Q-Chat group embed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    resetGroupMetadataCache();
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url === '/groups/1143') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              groupId: 1143,
              groupName: 'Qortal Friends',
              description: 'Come say hello',
              owner: 'Qowner',
              ownerPrimaryName: 'Alice',
              isOpen: true,
              memberCount: 12,
            }),
          };
        }
        if (url.startsWith('/groups/member/')) {
          return { ok: true, status: 200, json: async () => [] };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );
  });

  it('shows the subscription group avatar beside Encrypted', async () => {
    stubImageLoading();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        if (String(input) === '/groups/7') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              groupId: 7,
              groupName: 'Mansion',
              owner: 'ADDR',
              ownerPrimaryName: 'esmeralda',
              isOpen: false,
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post
            post={{
              ...samplePost,
              data: { ...samplePost.data, groupId: 7 },
            }}
          />
        </ThemeProvider>
      </Wrapper>
    );

    const avatars = await screen.findAllByRole('img', { name: 'Mansion' });
    expect(avatars[0]).toHaveAttribute(
      'src',
      expect.stringContaining('qortal_group_avatar_7')
    );
    expect(screen.getAllByText('Encrypted').length).toBeGreaterThan(0);
  });

  it('hides the raw invite URL and shows the group card', async () => {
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

    expect(
      screen.queryByText('qortal://use-group/action-join/groupid-1143')
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Come join/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Qortal Friends')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Join group' })).toBeInTheDocument();
  });
});
