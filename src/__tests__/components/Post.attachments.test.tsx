import type { MouseEvent } from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { backgroundVideosAtom } from '../../state/global/backgroundVideos';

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
  useLikes: () => ({ count: 0, likers: [], isLoading: false }),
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
import { publishQTubeLike } from '../../utils/qtubeStats';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, PostData } from '../../components/Post';

function renderPost(
  data: PostData['data'],
  onClick = vi.fn(),
  meta: { identifier?: string; name?: string; service?: string } = {}
) {
  vi.mocked(useGlobal).mockReturnValue(makeGlobalMock() as any);
  const store = createTestStore([[bookmarksLoadedForAtom, true]]);
  const Wrapper = jotaiWrapper(store);
  const post: PostData = {
    data: {
      text: 'Check this',
      timestamp: 1,
      name: 'bob',
      ...data,
    },
    qortalMetadata: {
      identifier: 'POST_FILE_1',
      name: 'bob',
      service: 'DOCUMENT',
      created: 1,
      ...meta,
    } as any,
  };
  return {
    store,
    ...render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={post} onClick={onClick} />
        </ThemeProvider>
      </Wrapper>
    ),
  };
}

describe('Post attachments', () => {
  beforeEach(() => {
    vi.mocked(useParentPost).mockReturnValue({
      parentPost: null,
      parentName: '',
      isLoadingParent: false,
    });
    vi.mocked(useVideoMetadata).mockReset();
    vi.mocked(useVideoMetadata).mockReturnValue({
      videosWithMetadata: [],
      isLoading: false,
    });
  });

  it('shows a themed audio player with play and save', () => {
    renderPost({
      attachments: [
        {
          name: 'alice',
          service: 'AUDIO',
          identifier: 'torq_file_song_1',
          filename: 'song.mp3',
          mimeType: 'audio/mpeg',
          title: 'Night Drive',
        },
      ],
    });
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByText('Night Drive')).toBeInTheDocument();
  });

  it('shows audio attachments as a playlist', () => {
    renderPost({
      attachments: [
        {
          name: 'alice',
          service: 'AUDIO',
          identifier: 'torq_file_song_1',
          filename: 'song.mp3',
          mimeType: 'audio/mpeg',
          title: 'Night Drive',
        },
        {
          name: 'alice',
          service: 'AUDIO',
          identifier: 'torq_file_song_2',
          filename: 'morning.mp3',
          mimeType: 'audio/mpeg',
          title: 'Morning Light',
        },
      ],
    });
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
    expect(screen.getByLabelText('Next track')).toBeInTheDocument();
    expect(screen.getAllByText('Night Drive').length).toBeGreaterThan(0);
    expect(screen.getByText('Morning Light')).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Save' }).length
    ).toBeGreaterThanOrEqual(2);
  });

  it('falls back to a file icon when the cover image fails to load', async () => {
    const { container } = renderPost({
      attachments: [
        {
          name: 'alice',
          service: 'FILE',
          identifier: 'qshare_file_zip_1',
          filename: 'torq.zip',
          mimeType: 'application/zip',
          title: 'torq.zip',
          thumbnail: {
            name: 'alice',
            service: 'IMAGE',
            identifier: 'torq_thumb_broken',
          },
        },
      ],
    });
    const cover = () =>
      container.querySelector(
        'img[src*="torq_thumb_broken"]'
      ) as HTMLImageElement;
    expect(cover()).toBeTruthy();
    fireEvent.error(cover());
    fireEvent.error(cover());
    await waitFor(() => {
      expect(
        container.querySelector('[data-testid="FolderZipIcon"]')
      ).toBeTruthy();
    });
  });

  it('plays a linked QDN video instead of listing it as a file', () => {
    renderPost({
      text: 'Bugonia Trailer',
      attachments: [
        {
          name: 'Simon James',
          service: 'VIDEO',
          identifier: 'subscreen_trailervid_ddb3e3e1af3bb53e',
          filename: 'Bugonia Official Trailer IMDb.mp4',
          mimeType: 'video/mp4',
          size: 27929256,
          title: 'Bugonia Official Trailer',
          source: 'qdn',
        },
      ],
    });

    expect(
      screen.getByRole('button', { name: 'Play Bugonia Official Trailer' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('inline-video')).toBeInTheDocument();
    expect(screen.queryByTestId('attachment-actions')).toBeNull();
    expect(screen.queryByText(/use-embed\/ATTACHMENT/)).toBeNull();
  });

  it('shows preview and save for a PDF attachment', () => {
    renderPost({
      attachments: [
        {
          name: 'PixelMage',
          service: 'FILE',
          identifier: 'qshare_file_book_7gJUg3',
          filename: 'book.pdf',
          mimeType: 'application/pdf',
          title: 'Pyramids',
          source: 'qshare',
          shareIdentifier: 'qshare_file_book_cvf4xO_metadata',
        },
      ],
    });
    expect(screen.getByRole('button', { name: 'Preview' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByTestId('attachment-actions')).toBeInTheDocument();
    expect(screen.getByLabelText('Open in Q-Share')).toBeInTheDocument();
    expect(screen.getByTestId('post-attachments')).toHaveStyle({
      alignItems: 'center',
    });
  });

  it('parks a file on the side panel so it fetches there', () => {
    const { store } = renderPost({
      attachments: [
        {
          name: 'PixelMage',
          service: 'FILE',
          identifier: 'big-book',
          filename: 'book.pdf',
          mimeType: 'application/pdf',
          title: 'Pyramids',
        },
      ],
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Keep fetching in the side panel' })
    );
    expect(store.get(backgroundVideosAtom)).toMatchObject([
      { id: 'FILE:PixelMage:big-book', kind: 'pdf', title: 'Pyramids' },
    ]);
  });

  it('expands a long feed post from Show more instead of opening it', () => {
    const onClick = vi.fn();
    renderPost({ text: 'word '.repeat(100) }, onClick);
    const more = screen.getByText('Show more');
    fireEvent.pointerDown(more, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(more, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.click(more);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByText('Show less')).toBeInTheDocument();
  });

  it('does not show Show more for short text plus a hidden attachment link', () => {
    const embed =
      'qortal://use-embed/ATTACHMENT?name=Simmon%20James&identifier=qshare_file_luciano-pavarotti-i-hate-you_abc123&service=AUDIO&fileName=LucianoPavarotti-IhateYou.mp3&mimeType=audio%2Fmpeg&title=LucianoPavarotti%20-%20I%20hate%20You&source=qshare&shareIdentifier=qshare_file_luciano-pavarotti-i-hate-you_xyz_metadata&thumbName=Simmon%20James&thumbService=IMAGE&thumbIdentifier=cover-art';
    expect(embed.length).toBeGreaterThan(280);
    renderPost({
      text: `Testest\n\n${embed}`,
      attachments: [
        {
          name: 'Simmon James',
          service: 'AUDIO',
          identifier: 'qshare_file_luciano-pavarotti-i-hate-you_abc123',
          filename: 'LucianoPavarotti-IhateYou.mp3',
          mimeType: 'audio/mpeg',
          title: 'LucianoPavarotti - I hate You',
        },
      ],
    });
    expect(screen.getByText('Testest')).toBeInTheDocument();
    expect(screen.getByText('Testest').textContent).toBe('Testest');
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('hides an attachment link that has no file id when the player is shown', () => {
    const embed =
      'qortal://use-embed/ATTACHMENT?name=Simon+James&service=FILE&identifier=&mimeType=audio%2Fmpeg&fileName=spring.mp3&title=The+Four+Seasons&source=qshare&thumbIdentifier=_thumb';
    expect(embed.length).toBeGreaterThan(80);
    renderPost({
      text: `New Torq is out.\n\n${embed}`,
      attachments: [
        {
          name: 'Simon James',
          service: 'FILE',
          identifier: 'song-1',
          filename: 'spring.mp3',
          mimeType: 'audio/mpeg',
          title: 'The Four Seasons',
        },
      ],
    });
    expect(screen.getByText('New Torq is out.')).toBeInTheDocument();
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
    expect(screen.queryByText(/use-embed\/ATTACHMENT/)).toBeNull();
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('does not show Show more after an edited short formatted post keeps a hidden embed', () => {
    const embed =
      'qortal://use-embed/ATTACHMENT?name=Simmon%20James&identifier=qshare_file_luciano-pavarotti-i-hate-you_abc123&service=AUDIO&fileName=LucianoPavarotti-IhateYou.mp3&mimeType=audio%2Fmpeg&title=LucianoPavarotti%20-%20I%20hate%20You&source=qshare&shareIdentifier=qshare_file_luciano-pavarotti-i-hate-you_xyz_metadata&thumbName=Simmon%20James&thumbService=IMAGE&thumbIdentifier=cover-art';
    renderPost({
      text: `Testest\n\n${embed}`,
      richText: `<b>Testest</b><p><br></p><p>${embed}</p>`,
      attachments: [
        {
          name: 'Simmon James',
          service: 'AUDIO',
          identifier: 'qshare_file_luciano-pavarotti-i-hate-you_abc123',
          filename: 'LucianoPavarotti-IhateYou.mp3',
          mimeType: 'audio/mpeg',
          title: 'LucianoPavarotti - I hate You',
        },
      ],
    });
    expect(screen.getByText('Testest')).toBeInTheDocument();
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('shows the parent post player and files inside a reply', () => {
    const embed =
      'qortal://use-embed/ATTACHMENT?name=Simon+James&service=FILE&identifier=song-1&mimeType=audio%2Fmpeg&fileName=night.mp3';
    vi.mocked(useParentPost).mockReturnValue({
      parentPost: {
        qortalMetadata: {
          identifier: 'POST_PARENT',
          name: 'Simon James',
          service: 'DOCUMENT',
          created: 1,
          size: 0,
        },
        data: {
          text: `New Torq is out.\n\n${embed}`,
          timestamp: 1,
          name: 'Simon James',
          attachments: [
            {
              name: 'Simon James',
              service: 'FILE',
              identifier: 'song-1',
              filename: 'night.mp3',
              mimeType: 'audio/mpeg',
              title: 'Night Drive',
            },
            {
              name: 'Simon James',
              service: 'FILE',
              identifier: 'notes-1',
              filename: 'notes.pdf',
              mimeType: 'application/pdf',
              title: 'Notes',
            },
          ],
        },
      },
      isLoadingParent: false,
    });

    renderPost({
      text: 'Love this player',
      location: {
        name: 'Simon James',
        identifier: 'POST_PARENT',
        service: 'DOCUMENT',
      },
    });

    expect(screen.getByText('New Torq is out.')).toBeInTheDocument();
    expect(screen.getByText('Love this player')).toBeInTheDocument();
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Play').closest('[data-compact="true"]')
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Preview' })).toBeInTheDocument();
    expect(screen.queryByText(/use-embed\/ATTACHMENT/)).toBeNull();
  });

  it('opens the quoted parent instead of the reply around it', () => {
    const onClick = vi.fn();
    vi.mocked(useParentPost).mockReturnValue({
      parentPost: {
        qortalMetadata: {
          identifier: 'POST_PARENT',
          name: 'Simon James',
          service: 'DOCUMENT',
          created: 1,
          size: 0,
        },
        data: {
          text: 'Parent at any depth',
          timestamp: 1,
          name: 'Simon James',
          location: {
            name: 'alice',
            identifier: 'POST_ROOT',
            service: 'DOCUMENT',
          },
        },
      },
      parentName: 'Simon James',
      isLoadingParent: false,
    });

    renderPost(
      {
        text: 'A nested reply',
        location: {
          name: '',
          identifier: 'POST_PARENT',
          service: 'DOCUMENT',
        },
      },
      onClick
    );

    fireEvent.click(screen.getByTestId('parent-post'));
    expect(onClick).toHaveBeenCalledWith('POST_PARENT', 'Simon James');
    expect(onClick).not.toHaveBeenCalledWith('POST_FILE_1', 'bob');
  });

  it('shows the resolved reply target instead of a bare @', () => {
    vi.mocked(useParentPost).mockReturnValue({
      parentPost: null,
      parentName: 'Juan Qortal',
      isLoadingParent: false,
    });
    renderPost({
      text: 'The photo is in the reply',
      location: { name: '', identifier: 'POST_PARENT', service: 'DOCUMENT' },
    });
    // The person answered shows with their picture, as a mention does.
    expect(
      screen.getByRole('link', { name: '@Juan Qortal' })
    ).toHaveTextContent('Juan Qortal');
    expect(screen.queryByText('Replying to a post')).not.toBeInTheDocument();
  });

  it('does not leave a dangling @ when the reply target name is unknown', () => {
    renderPost({
      text: 'Still looking up the parent',
      location: { name: '', identifier: 'POST_PARENT', service: 'DOCUMENT' },
    });
    expect(screen.getByText('Replying to a post')).toBeInTheDocument();
    expect(screen.queryByText('@')).not.toBeInTheDocument();
  });

  it('shows a linked Q-Tube video as a card when the author chose it', async () => {
    vi.mocked(useVideoMetadata).mockImplementation((videos) => ({
      videosWithMetadata: (videos || []).map((video) => ({
        videoUrl: '/video',
        metadataIdentifier: video.identifier,
        metadataName: video.name,
        display: video.display === 'card' ? ('card' as const) : undefined,
        metadata: {
          title: 'Lake Skating',
          version: 1,
          fullDescription: 'First freeze of the fall.',
          htmlDescription: '',
          videoImage: 'data:image/png;base64,abc',
          videoReference: {
            name: video.name,
            identifier: 'qtube_vid_lake-skating_AoZr3UQL',
            service: 'VIDEO',
          },
          category: 5,
          videoType: 'mp4',
          filename: 'lake.mp4',
          fileSize: 10,
          duration: 75,
        },
      })),
      isLoading: false,
    }));
    renderPost({
      text: 'Winter is coming',
      timestamp: 1,
      name: 'bob',
      videos: [
        {
          name: 'Tribal',
          identifier: 'qtube_vid_lake-skating_AoZr3UQL_metadata',
          service: 'DOCUMENT',
          display: 'card',
        },
      ],
    });

    const card = screen.getByTestId('qtube-video-card');
    expect(card).toHaveTextContent('Lake Skating');
    expect(card).toHaveTextContent('First freeze of the fall.');
    expect(card).toHaveTextContent('Lifestyle');
    expect(card).toHaveTextContent('1:15');
    expect(
      screen.getByRole('button', { name: 'Watch on Q-Tube' })
    ).toBeInTheDocument();
    // The post carries the video's conversation: the card leaves its pills
    // to the post, whose heart counts the video's likes.
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Liked by 12 people' })
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /on Q-Tube, 12 likes/ })
    ).toBeNull();
    expect(screen.queryByTestId('tqc1-comments-button')).toBeNull();

    // The heart likes the video on Q-Tube.
    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    await waitFor(() => {
      expect(publishQTubeLike).toHaveBeenCalledWith(
        'alice',
        'LIKEHASHxxxxxxxxxxxx',
        true
      );
    });
    expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(
      screen.getByRole('button', { name: 'Liked by 13 people' })
    ).toBeInTheDocument();
  });

  it('asks who gets a SuperLike on someone else’s video, then SuperLikes it on Q-Tube', async () => {
    vi.mocked(useVideoMetadata).mockImplementation((videos) => ({
      videosWithMetadata: (videos || []).map((video) => ({
        videoUrl: '/video',
        metadataIdentifier: video.identifier,
        metadataName: video.name,
        display: 'card' as const,
        metadata: {
          title: 'Lake Skating',
          version: 1,
          fullDescription: '',
          htmlDescription: '',
          videoReference: {
            name: video.name,
            identifier: 'qtube_vid_lake-skating_AoZr3UQL',
            service: 'VIDEO',
          },
          category: 5,
          videoType: 'mp4',
          filename: 'lake.mp4',
          fileSize: 10,
          duration: 75,
        },
      })),
      isLoading: false,
    }));
    renderPost({
      text: 'Winter is coming',
      timestamp: 1,
      name: 'bob',
      videos: [
        {
          name: 'Tribal',
          identifier: 'qtube_vid_lake-skating_AoZr3UQL_metadata',
          service: 'DOCUMENT',
          display: 'card',
        },
      ],
    });
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Liked by 12 people' })
      ).toBeInTheDocument();
    });
    // The SuperLike appears once you like it, as on any post.
    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    fireEvent.click(await screen.findByRole('button', { name: 'SuperLike' }));

    expect(await screen.findByText('Who gets your SuperLike?')).toBeVisible();
    expect(
      screen.getByRole('button', { name: /bob, who posted it/ })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Both/ })).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /Tribal, who made the video/ })
    );
    expect(await screen.findByText('SuperLike on Q-Tube')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByText('Who gets your SuperLike?')).toBeNull();
    });
  }, 15000);

  it('labels a Q-Tube comment shown as a reply, and its SuperLike', () => {
    renderPost(
      {
        text: 'Great show',
        timestamp: 1,
        name: 'siddi',
        app: 'Q-Tube',
        qtubeSuperLike: { amount: 10, to: 'Tribal' },
      } as PostData['data'],
      vi.fn(),
      {
        identifier: 'qtube_superlike_hhhhhhhhhhhhhhhhhhhh_SLxxxx1',
        name: 'siddi',
        service: 'BLOG_COMMENT',
      }
    );
    expect(screen.getAllByTestId('written-in-label')[0]).toHaveTextContent(
      'Q-Tube'
    );
    expect(screen.getByTestId('superlike-reply-badge')).toHaveAttribute(
      'aria-label',
      'SuperLike ✨, 10 QORT to Tribal'
    );
  });

  it('opens a comment written in another app there from its label, not the post', async () => {
    const qortalRequest = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    const onClick = vi.fn();
    const link =
      'qortal://APP/SubWire/article/Simon%20James/7l1NGsWiY0SgPb-abc';
    renderPost(
      {
        text: 'Now this comment is coming from SubWire',
        timestamp: 1,
        name: 'Simon James',
        app: 'SubWire',
        appLink: link,
      } as PostData['data'],
      onClick,
      {
        identifier: `tqc1-${'a'.repeat(16)}-0-${'b'.repeat(12)}`,
        name: 'Simon James',
        service: 'COMMENT',
      }
    );
    const label = screen.getAllByRole('button', {
      name: 'Written in SubWire. Open it in SubWire',
    })[0];
    expect(label).toHaveTextContent('SubWire');
    fireEvent.click(label);
    await waitFor(() => {
      expect(qortalRequest).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: link,
      });
    });
    expect(onClick).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('keeps the label plain when its link is not an app link', () => {
    renderPost(
      {
        text: 'Hi',
        timestamp: 1,
        name: 'dave',
        app: 'SubWire',
        appLink: 'https://example.com',
      } as PostData['data'],
      vi.fn(),
      {
        identifier: `tqc1-${'a'.repeat(16)}-0-${'c'.repeat(12)}`,
        name: 'dave',
        service: 'COMMENT',
      }
    );
    const label = screen.getAllByTestId('written-in-label')[0];
    expect(label.tagName).toBe('SPAN');
    expect(
      screen.queryByRole('button', { name: /Open it in SubWire/ })
    ).toBeNull();
  });

  it('gives a Torq post no app label, whatever its body says', () => {
    renderPost({
      text: 'Mine',
      timestamp: 1,
      name: 'bob',
      app: 'Q-Tube',
    } as PostData['data']);
    expect(screen.queryByTestId('written-in-label')).toBeNull();
  });

  it('shows only the player for a linked Q-Tube video without the card choice', () => {
    vi.mocked(useVideoMetadata).mockImplementation((videos) => ({
      videosWithMetadata: (videos || []).map((video) => ({
        videoUrl: '/video',
        metadataIdentifier: video.identifier,
        metadataName: video.name,
        metadata: {
          title: 'Lake Skating',
          version: 1,
          fullDescription: 'First freeze of the fall.',
          htmlDescription: '',
          videoReference: {
            name: video.name,
            identifier: 'qtube_vid_lake-skating_AoZr3UQL',
            service: 'VIDEO',
          },
          category: 5,
          videoType: 'mp4',
          filename: 'lake.mp4',
          fileSize: 10,
          duration: 75,
        },
      })),
      isLoading: false,
    }));
    renderPost({
      text: 'Winter is coming',
      timestamp: 1,
      name: 'bob',
      videos: [
        {
          name: 'Tribal',
          identifier: 'qtube_vid_lake-skating_AoZr3UQL_metadata',
          service: 'DOCUMENT',
        },
      ],
    });

    expect(screen.queryByTestId('qtube-video-card')).toBeNull();
    expect(screen.getByTestId('inline-video')).toBeInTheDocument();
  });

  it('shows parent images, gifs, and videos in a smaller quote', () => {
    const gifEmbed =
      'qortal://use-embed/IMAGE?name=alice&identifier=gif-wave&service=IMAGE&mimeType=image%2Fgif&timestamp=1';
    vi.mocked(useVideoMetadata).mockImplementation((videos) => ({
      videosWithMetadata: (videos || []).map((video) => ({
        videoUrl: '/video',
        metadataIdentifier: video.identifier,
        metadataName: video.name,
        metadata: {
          title: 'Sunset clip',
          version: 1,
          fullDescription: '',
          htmlDescription: '',
          videoImage: 'data:image/png;base64,abc',
          videoReference: {
            name: video.name,
            identifier: 'sunset-file',
            service: 'VIDEO',
          },
          category: 1,
          videoType: 'mp4',
          filename: 'sunset.mp4',
          fileSize: 10,
          duration: 12,
        },
      })),
      isLoading: false,
    }));
    vi.mocked(useParentPost).mockReturnValue({
      parentPost: {
        qortalMetadata: {
          identifier: 'POST_PARENT',
          name: 'alice',
          service: 'DOCUMENT',
          created: 1,
          size: 0,
        },
        data: {
          text: `Look at this\n\n${gifEmbed}`,
          timestamp: 1,
          name: 'alice',
          images: [{ src: 'abc' }],
          gifs: [
            {
              identifier: 'gif-wave',
              name: 'alice',
              libraryGif: true,
              mimeType: 'image/gif',
              service: 'IMAGE',
              description: 'Wave',
              timestamp: 1,
            },
          ],
          videos: [
            {
              identifier: 'sunset-meta',
              name: 'alice',
              service: 'DOCUMENT',
            },
          ],
        },
      },
      isLoadingParent: false,
    });

    renderPost({
      text: 'Replying with the clip',
      location: {
        name: 'alice',
        identifier: 'POST_PARENT',
        service: 'DOCUMENT',
      },
    });

    const quote = screen.getByTestId('quoted-media');
    expect(quote).toHaveAttribute('data-compact', 'true');
    expect(screen.getByTestId('quoted-image')).toBeInTheDocument();
    expect(screen.getByTestId('quoted-gif')).toBeInTheDocument();
    expect(screen.getByLabelText('Wave')).toBeInTheDocument();
    expect(screen.getByText('Sunset clip')).toBeInTheDocument();
    expect(screen.getByText('Look at this')).toBeInTheDocument();
    expect(screen.queryByText('1 image')).toBeNull();
    expect(screen.queryByText('1 video')).toBeNull();
    expect(screen.queryByText(/use-embed\/IMAGE/)).toBeNull();

    const author = document.querySelector('[data-post-author]');
    expect(author).toBeTruthy();
    expect(author).toHaveTextContent('bob');
    expect(getComputedStyle(author!).order).toBe('-1');
    expect(getComputedStyle(author!.parentElement!).flexDirection).toBe(
      'column'
    );
    expect(
      author!.compareDocumentPosition(quote) & Node.DOCUMENT_POSITION_PRECEDING
    ).toBeTruthy();

    const clip = screen.getByRole('button', { name: 'Play Sunset clip' });
    expect(clip.closest('[data-orientation]')).toHaveAttribute(
      'data-video-size',
      'quote'
    );
    fireEvent.click(clip);
    expect(
      screen.getByRole('button', { name: 'Save video' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close video' })).toBeNull();
  });

  it('plays and opens feed attachments without opening the post', () => {
    const onClick = vi.fn();
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    renderPost(
      {
        images: [{ src: 'abc' }],
        attachments: [
          {
            name: 'alice',
            service: 'AUDIO',
            identifier: 'torq_file_song_1',
            filename: 'song.mp3',
            mimeType: 'audio/mpeg',
            title: 'Night Drive',
          },
          {
            name: 'PixelMage',
            service: 'FILE',
            identifier: 'qshare_file_book_7gJUg3',
            filename: 'book.pdf',
            mimeType: 'application/pdf',
            title: 'Pyramids',
          },
          {
            name: 'Simon James',
            service: 'VIDEO',
            identifier: 'subscreen_trailervid_ddb3e3e1af3bb53e',
            filename: 'Bugonia Official Trailer IMDb.mp4',
            mimeType: 'video/mp4',
            title: 'Bugonia Official Trailer',
          },
        ],
      },
      onClick
    );

    const tap = (element: HTMLElement) => {
      fireEvent.pointerDown(element, { button: 0, clientX: 8, clientY: 8 });
      fireEvent.pointerUp(element, { button: 0, clientX: 8, clientY: 8 });
      fireEvent.pointerCancel(element, { button: 0, clientX: 8, clientY: 8 });
      fireEvent.click(element);
    };

    const body = screen.getByText('Check this');
    fireEvent.pointerDown(body, { button: 0, clientX: 4, clientY: 4 });
    fireEvent.pointerUp(body, { button: 0, clientX: 4, clientY: 4 });
    expect(onClick).toHaveBeenCalledWith('POST_FILE_1', 'bob');
    onClick.mockClear();

    tap(screen.getByAltText('Media 1'));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Close image')).toBeInTheDocument();

    tap(
      screen.getByRole('button', {
        name: 'Play Bugonia Official Trailer',
        hidden: true,
      })
    );
    expect(onClick).not.toHaveBeenCalled();
    expect(
      document.querySelector('[data-play-when-ready="true"]')
    ).toBeTruthy();

    tap(screen.getByRole('button', { name: 'Play', hidden: true }));
    expect(onClick).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', {
        name: /Play|Pause|Fetching audio/,
        hidden: true,
      })
    ).toBeInTheDocument();

    tap(screen.getByText('Pyramids'));
    expect(onClick).not.toHaveBeenCalled();
    expect(
      screen.getByRole('dialog', { name: 'Pyramids' })
    ).toBeInTheDocument();
  });

  it('shows photo buttons on the next tap without opening the post', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('1000px') || query.includes('coarse'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }));
    const onClick = vi.fn();
    renderPost({ images: [{ src: 'abc' }] }, onClick);

    const tap = (element: HTMLElement | Window) => {
      fireEvent.pointerDown(element, { button: 0, clientX: 40, clientY: 80 });
      fireEvent.pointerUp(element, { button: 0, clientX: 40, clientY: 80 });
      fireEvent.click(element);
    };

    tap(screen.getByAltText('Media 1'));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Close image' })).toBeNull();

    const stage = screen.getByTestId('image-reel').parentElement as HTMLElement;
    tap(stage);
    expect(
      screen.getByRole('button', { name: 'Close image' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Save image' })
    ).toBeInTheDocument();
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.pointerDown(screen.getByText('Check this'), {
      button: 0,
      clientX: 12,
      clientY: 12,
    });
    fireEvent.pointerUp(window, { button: 0, clientX: 12, clientY: 12 });
    fireEvent.click(screen.getByText('Check this'));
    expect(onClick).not.toHaveBeenCalled();

    vi.mocked(window.matchMedia).mockRestore();
  });
});
