import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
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
  checkGroupHasSubscription: vi.fn(),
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

import { checkGroupHasSubscription, useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { memberGroupsAtom } from '../../state/global/profile';
import { resetGroupMetadataCache } from '../../utils/groupMetadata';
import { resetProfileSubscriptionCache } from '../../utils/profileSubscriptions';
import { Post, PostData } from '../../components/Post';

const lockedPost: PostData = {
  data: {
    text: '',
    timestamp: 1,
    name: 'bob',
    groupId: 7,
    encryptedContent: 'cipher-text',
    resourcesTypes: ['image'],
  },
  qortalMetadata: {
    identifier: 'GROUP_POST',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}

function renderLocked(member: boolean) {
  const Wrapper = jotaiWrapper(
    createTestStore([
      [bookmarksLoadedForAtom, 'alice'],
      [memberGroupsAtom, new Map(member ? [[7, 'Mansion']] : [])],
    ])
  );
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter initialEntries={['/']}>
          <Post post={lockedPost} />
          <Where />
        </MemoryRouter>
      </ThemeProvider>
    </Wrapper>
  );
}

describe('a group post that will not open', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    resetGroupMetadataCache();
    resetProfileSubscriptionCache();
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<typeof useGlobal>
    );
    vi.mocked(checkGroupHasSubscription).mockResolvedValue({ exists: false });
    vi.stubGlobal(
      'qortalRequest',
      vi.fn(async () => {
        throw new Error('Unable to decrypt');
      })
    );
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
              memberCount: 3,
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );
  });

  it('tells a member the group key is still to come', async () => {
    renderLocked(true);
    expect(
      await screen.findByText("This post didn't open")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/You're in Mansion. If you joined after its encryption key/)
    ).toBeInTheDocument();
    // A member is never asked to subscribe.
    expect(checkGroupHasSubscription).not.toHaveBeenCalled();
  });

  it('tells anyone else only members of the private group can read it', async () => {
    renderLocked(false);
    expect(
      await screen.findByText(
        'Only members of Mansion can read this post, its replies and its poll.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('This post is encrypted')).toBeInTheDocument();
  });

  it('offers a subscription when the group is one', async () => {
    vi.mocked(checkGroupHasSubscription).mockResolvedValue({
      exists: true,
      groupId: 7,
      title: 'VIP',
    } as Awaited<ReturnType<typeof checkGroupHasSubscription>>);
    renderLocked(false);
    expect(
      await screen.findByText(
        /This post is for subscribers only. Subscribe to bob/
      )
    ).toBeInTheDocument();
  });

  it("opens the group's page from the Encrypted badge", async () => {
    renderLocked(false);
    const badge = await screen.findByRole('button', {
      name: /Encrypted to .* Open the group/,
    });
    fireEvent.click(badge);
    expect(screen.getByTestId('where')).toHaveTextContent('/search/groups/7');
  });
});
