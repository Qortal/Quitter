import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const { hashString, fetchLikes, hoverCapable } = vi.hoisted(() => ({
  hashString: vi.fn(async (value: string) => `h-${value}`),
  fetchLikes: vi.fn(
    async () => [] as Array<{ name?: string; created?: number }>
  ),
  hoverCapable: { current: false },
}));

vi.mock('@mui/material', async () => {
  const actual =
    await vi.importActual<typeof import('@mui/material')>('@mui/material');
  return {
    ...actual,
    useMediaQuery: (query: unknown, options?: unknown) => {
      if (query === '(hover: hover) and (pointer: fine)') {
        return hoverCapable.current;
      }
      return actual.useMediaQuery(query as never, options as never);
    },
  };
});

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: { name: 'alice' },
    identifierOperations: { hashString },
    lists: {
      fetchResourcesResultsOnly: fetchLikes,
      deleteResource: async () => true,
    },
  }),
  EnumCollisionStrength: { HIGH: 14 },
  showError: vi.fn(),
  showSuccess: vi.fn(),
  VideoPlayer: () => null,
}));

import { SubwireArticleEmbeds } from '../../components/SubwireArticleEmbed';
import { resetSubwirePreviewCache } from '../../utils/subwireLinks';
import { fullScreenRequests, phoneInGo } from '../../test/goFullScreen';
import { goEndsFullScreen } from '../../test/goBack';
import { QORTAL_FULL_SCREEN_RELEASE_MS } from '../../hooks/useQortalFullScreen';

const publicationLink =
  'qortal://APP/SubWire/publication/JonahQ/7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1';

const qortalRequestMock = vi.fn();

function renderEmbeds(
  source: string,
  onUserClick?: (userName: string) => void
) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <SubwireArticleEmbeds source={source} onUserClick={onUserClick} />
    </ThemeProvider>
  );
}

describe('SubwireArticleEmbeds', () => {
  // The reader lazy-loads both players. Under the full suite, transforming
  // those chunks on first use can outlast findBy's timeout, so this test
  // failed only when run with everything else. Load them up front.
  beforeAll(async () => {
    await Promise.all([
      import('../../components/InlinePostVideo'),
      import('../../components/ThemedAudioPlayer'),
    ]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    hoverCapable.current = false;
    fetchLikes.mockReset();
    fetchLikes.mockResolvedValue([]);
    resetSubwirePreviewCache();
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue({
      title: 'Why Qortal Matters',
      subtitle: 'A short deck',
      content: 'Hello from the article.',
      name: 'JonahQ',
      timestamp: 1_700_000_000_000,
      coverImage: { name: 'cover.webp', src: 'UklGRmVtYmVkZGVkLXdlYnA=' },
    });
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('opens the article in Torq and can like it', async () => {
    renderEmbeds(`Read ${publicationLink}`);

    await waitFor(() => {
      expect(screen.getByText('Why Qortal Matters')).toBeInTheDocument();
    });
    expect(screen.getByText('SubWire')).toBeInTheDocument();
    expect(screen.getByText('A short deck')).toBeInTheDocument();
    expect(screen.getByText(/JonahQ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Read article' }));
    expect(
      await screen.findByText('Hello from the article.')
    ).toBeInTheDocument();
    expect(qortalRequestMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'OPEN_NEW_TAB' })
    );

    const like = await screen.findByRole('button', { name: 'Like article' });
    await waitFor(() => expect(like).toBeEnabled());
    fireEvent.click(like);
    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'PUBLISH_QDN_RESOURCE',
        service: 'DOCUMENT',
        name: 'alice',
        identifier:
          'h-likeh-7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1',
        data64: btoa('this article has been liked'),
      });
    });
  });

  it('reads an article on the whole screen of a phone in Qortal GO', async () => {
    const restore = phoneInGo(['600px']);
    try {
      renderEmbeds(`Read ${publicationLink}`);
      fireEvent.click(
        await screen.findByRole('button', { name: 'Read article' })
      );
      expect(
        await screen.findByText('Hello from the article.')
      ).toBeInTheDocument();
      expect(fullScreenRequests(qortalRequestMock)).toEqual([true]);
      fireEvent.click(screen.getByRole('button', { name: 'Close article' }));
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequestMock)).toEqual([true, false])
      );
    } finally {
      restore();
    }
  });

  it('closes an article on Android Back in Qortal GO', async () => {
    const restore = phoneInGo(['600px']);
    try {
      renderEmbeds(`Read ${publicationLink}`);
      fireEvent.click(
        await screen.findByRole('button', { name: 'Read article' })
      );
      expect(
        await screen.findByText('Hello from the article.')
      ).toBeInTheDocument();
      goEndsFullScreen();
      await waitFor(() =>
        expect(screen.queryByText('Hello from the article.')).toBeNull()
      );
      // GO has already ended full screen.
      await new Promise((resolve) =>
        setTimeout(resolve, QORTAL_FULL_SCREEN_RELEASE_MS + 50)
      );
      expect(fullScreenRequests(qortalRequestMock)).toEqual([true]);
    } finally {
      restore();
    }
  });

  it('shows who liked an article when the like count is clicked', async () => {
    fetchLikes.mockResolvedValue([
      { name: 'bob', created: 2 },
      { name: 'cara', created: 1 },
    ]);
    const onUserClick = vi.fn();
    renderEmbeds(`Read ${publicationLink}`, onUserClick);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Read article' })
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Liked by 2 people' })
    );

    expect(await screen.findByText('@bob')).toBeInTheDocument();
    expect(screen.getByText('@cara')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /@bob/i }));
    expect(onUserClick).toHaveBeenCalledWith('bob');
    await waitFor(() => {
      expect(
        screen.queryByText('Hello from the article.')
      ).not.toBeInTheDocument();
    });
  });

  it('follows links inside the article', async () => {
    qortalRequestMock.mockImplementation(async (request: { action: string }) =>
      request.action === 'FETCH_QDN_RESOURCE'
        ? {
            title: 'Why Qortal Matters',
            content:
              'Join qortal://use-group/action-join/groupid-820 or read [the blog](qortal://APP/Q-Blog/alice/notes).',
            name: 'JonahQ',
          }
        : true
    );
    renderEmbeds(`Read ${publicationLink}`);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Read article' })
    );

    const join = await screen.findByRole('link', {
      name: 'qortal://use-group/action-join/groupid-820',
    });
    fireEvent.click(join);
    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'JOIN_GROUP',
        groupId: 820,
      });
    });

    fireEvent.click(screen.getByRole('link', { name: 'the blog' }));
    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: 'qortal://APP/Q-Blog/alice/notes',
      });
    });
  });

  it('shows who liked an article when the likes are hovered', async () => {
    hoverCapable.current = true;
    fetchLikes.mockResolvedValue([{ name: 'bob', created: 2 }]);
    renderEmbeds(`Read ${publicationLink}`);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Read article' })
    );
    await screen.findByRole('button', { name: 'Liked by 1 person' });
    fireEvent.mouseEnter(screen.getByTestId('like-accounts-hover'));

    expect(await screen.findByText('@bob')).toBeInTheDocument();
    expect(screen.getByTestId('like-accounts-panel')).toBeInTheDocument();
  });

  it('opens the article in Subwire from the card', async () => {
    renderEmbeds(`Read ${publicationLink}`);
    await waitFor(() => {
      expect(screen.getByText('Why Qortal Matters')).toBeInTheDocument();
    });
    expect(screen.getAllByTestId('subwire-avatar').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Open in Subwire' }));
    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: publicationLink,
      });
    });
  });

  it("marks a link from SubWire's test copy and opens the copy", async () => {
    const testCopyLink =
      'qortal://APP/GsB/article/Alice/7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1';
    renderEmbeds(`Testing ${testCopyLink}`);
    await waitFor(() => {
      expect(screen.getByText('Why Qortal Matters')).toBeInTheDocument();
    });
    expect(screen.getByText('SubWire')).toBeInTheDocument();
    expect(screen.getByTestId('subwire-test-label')).toHaveTextContent('test');
    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'FETCH_QDN_RESOURCE',
      name: 'Alice',
      service: 'DOCUMENT',
      identifier: '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Open in Subwire' }));
    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: testCopyLink,
      });
    });

    // The reader carries the label too.
    fireEvent.click(screen.getByRole('button', { name: 'Read article' }));
    expect(
      await screen.findByText('Hello from the article.')
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('subwire-test-label')).toHaveLength(2);
  });

  it("marks a test copy's link when its article can't be found", async () => {
    qortalRequestMock.mockResolvedValue(null);
    renderEmbeds(
      'qortal://APP/GsB/publication/Bob/7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-b2-v1'
    );
    expect(await screen.findByText('Article not found')).toBeInTheDocument();
    expect(screen.getByTestId('subwire-test-label')).toBeInTheDocument();
  });

  it('shows no test label on a link to SubWire itself', async () => {
    renderEmbeds(`Read ${publicationLink}`);
    await waitFor(() => {
      expect(screen.getByText('Why Qortal Matters')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read article' }));
    expect(
      await screen.findByText('Hello from the article.')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('subwire-test-label')).toBeNull();
  });

  it('plays episode video and audio inside the reader', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/resource/status/')) {
        return {
          ok: true,
          json: async () => ({ status: 'READY', percentLoaded: 100 }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);
    qortalRequestMock.mockImplementation(
      async (params: { identifier?: string }) => {
        if (params.identifier === 'video-meta') {
          return {
            title: 'Episode',
            filename: 'ep.mp4',
            videoType: 'video/mp4',
            videoReference: {
              name: 'JonahQ',
              service: 'VIDEO',
              identifier: 'qtube1',
            },
          };
        }
        if (params.identifier === 'audio-meta') {
          return {
            title: 'Talk',
            filename: 'talk.mp3',
            mimeType: 'audio/mpeg',
            audioReference: {
              name: 'JonahQ',
              service: 'AUDIO',
              identifier: 'audio1',
            },
          };
        }
        return {
          title: 'Show notes',
          content: 'Listen below.',
          name: 'JonahQ',
          media: [
            {
              name: 'JonahQ',
              identifier: 'video-meta',
              service: 'DOCUMENT',
              mimeType: 'video/mp4',
            },
            {
              name: 'JonahQ',
              identifier: 'audio-meta',
              service: 'DOCUMENT',
              mimeType: 'audio/mpeg',
            },
          ],
        };
      }
    );

    renderEmbeds(`Watch ${publicationLink}`);
    await waitFor(() => {
      expect(screen.getByText('Show notes')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read article' }));
    // The reader loads both players lazily; a busy test run needs longer.
    expect(
      await screen.findByRole(
        'button',
        { name: 'Play Episode' },
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
    expect(
      await screen.findByTestId('audio-title', {}, { timeout: 5000 })
    ).toHaveTextContent('Talk');
    expect(qortalRequestMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'OPEN_NEW_TAB' })
    );
  });

  it('renders nothing when the post has no SubWire article', () => {
    const { container } = renderEmbeds('Just a regular post');
    expect(container).toBeEmptyDOMElement();
  });
});
