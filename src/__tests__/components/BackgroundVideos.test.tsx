import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useResourceStatus: () => ({
    status: 'DOWNLOADING',
    percentLoaded: 42,
    isReady: false,
  }),
  VideoPlayer: () => <div data-testid="torq-video-player" />,
  useGlobal: () => ({
    auth: { name: 'bob' },
    identifierOperations: {
      hashString: async () => 'hash',
      buildIdentifier: async () => 'built-id',
      buildSearchPrefix: async () => 'prefix',
    },
    lists: {
      addNewResources: vi.fn(),
      deleteResource: vi.fn(),
      addList: vi.fn(),
      fetchResourcesResultsOnly: async () => [],
    },
  }),
  usePublish: () => ({ publishMultipleResources: vi.fn(async () => undefined) }),
  useListReturn: () => [],
  EnumCollisionStrength: { HIGH: 14 },
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showLoading: vi.fn(() => 'toast'),
  dismissToast: vi.fn(),
  formatTimestamp: () => '2h',
}));

vi.mock('../../utils/postQdn', () => ({
  publishReply: vi.fn(async () => 'reply-1'),
  publishRepost: vi.fn(async () => 'repost-1'),
  likePost: vi.fn(async () => undefined),
  unlikePost: vi.fn(async () => undefined),
}));

import { Provider, createStore } from 'jotai';
import {
  BackgroundVideoDialog,
  BackgroundVideoFetcher,
  BackgroundVideoHost,
  BackgroundVideoStack,
} from '../../components/BackgroundVideos';
import {
  backgroundVideosAtom,
  openBackgroundVideoIdAtom,
} from '../../state/global/backgroundVideos';
import { likePost, publishReply } from '../../utils/postQdn';
import type { BackgroundVideo, BackgroundVideoPost } from '../../utils/backgroundVideos';

const parked: BackgroundVideo[] = [
  {
    id: 'VIDEO:alice:waves',
    name: 'alice',
    service: 'VIDEO',
    identifier: 'waves',
    title: 'Waves',
    status: 'READY',
    percent: 100,
    addedAt: 2,
  },
  {
    id: 'VIDEO:alice:sunset',
    name: 'alice',
    service: 'VIDEO',
    identifier: 'sunset',
    title: 'Sunset',
    status: 'DOWNLOADING',
    percent: 15,
    addedAt: 1,
  },
];

function renderStack(
  videos: BackgroundVideo[] = parked,
  { fetch = false }: { fetch?: boolean } = {}
) {
  const store = createStore();
  store.set(backgroundVideosAtom, videos);
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        {fetch ? <BackgroundVideoFetcher /> : null}
        <BackgroundVideoStack />
        <BackgroundVideoDialog />
      </ThemeProvider>
    </Provider>
  );
  return store;
}

describe('background video stack', () => {
  it('shows every parked video, with progress and a ready state', () => {
    renderStack();

    expect(screen.getByText('Waves')).toBeInTheDocument();
    expect(screen.getByText('Sunset')).toBeInTheDocument();
    expect(screen.getByText('Fetching 15%')).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Fetching 15%' })
    ).toHaveAttribute('aria-valuenow', '15');
    expect(screen.getByRole('button', { name: 'Play Waves' })).toBeInTheDocument();
    expect(screen.getByText('Videos')).toBeInTheDocument();
  });

  it('hides the Videos label on the minimized phone dock', () => {
    const store = createStore();
    store.set(backgroundVideosAtom, parked);
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <BackgroundVideoStack compact />
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getByText('Waves')).toBeInTheDocument();
    expect(screen.queryByText('Videos')).not.toBeInTheDocument();
  });

  it('keeps reporting fetch progress after the player is minimized', async () => {
    renderStack(
      [
        {
          ...parked[1],
          status: 'SEARCHING',
          percent: 0,
        },
      ],
      { fetch: true }
    );

    expect(await screen.findByText('Fetching 42%')).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Fetching 42%' })
    ).toHaveAttribute('aria-valuenow', '42');
  });

  it('shows a moving fetch bar before the first percent arrives', () => {
    renderStack([
      {
        ...parked[1],
        status: 'SEARCHING',
        percent: 0,
      },
    ]);

    const bar = screen.getByRole('progressbar', { name: 'Fetching…' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
  });

  it('plays a video opened from the stack and can dismiss one video', () => {
    const store = renderStack([parked[0]]);

    fireEvent.click(screen.getByRole('button', { name: 'Play Waves' }));
    expect(store.get(openBackgroundVideoIdAtom)).toBe('VIDEO:alice:waves');
    expect(document.querySelector('[data-play-when-ready="true"]')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Waves', hidden: true }));
    expect(store.get(backgroundVideosAtom)).toEqual([]);
    expect(store.get(openBackgroundVideoIdAtom)).toBeNull();
  });

  it('removes a side-panel video after it is opened and closed', () => {
    const store = renderStack([parked[0]]);

    fireEvent.click(screen.getByRole('button', { name: 'Play Waves' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close video' }));

    expect(store.get(backgroundVideosAtom)).toEqual([]);
    expect(store.get(openBackgroundVideoIdAtom)).toBeNull();
    expect(screen.queryByText('Waves')).not.toBeInTheDocument();
  });

  it('shows the publisher, post, like, repost, and a reply under the playing video', async () => {
    const post: BackgroundVideoPost = {
      text: 'Waves at dusk @{carol}\n\nqortal://use-embed/ATTACHMENT?name=alice&service=VIDEO&identifier=sunset&mimeType=video%2Fmp4&fileName=sunset.mp4',
      created: 20,
      likeIdentifier: 'post-waves',
      authorName: 'alice',
      replyToIdentifier: 'post-waves',
      replyToName: 'alice',
      service: 'DOCUMENT',
    };
    renderStack([
      {
        ...parked[0],
        post,
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Play Waves' }));

    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByText('2h')).toBeInTheDocument();
    expect(screen.getByTestId('background-video-post')).toHaveTextContent(
      'Waves at dusk @carol'
    );
    expect(screen.getByTestId('background-video-post')).not.toHaveTextContent(
      'use-embed'
    );
    expect(document.querySelector('[data-play-when-ready="true"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Like' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Repost' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    await waitFor(() => {
      expect(likePost).toHaveBeenCalledWith(
        'post-waves',
        expect.anything(),
        'bob',
        expect.anything()
      );
    });
    expect(document.querySelector('[data-play-when-ready="true"]')).toBeTruthy();

    fireEvent.change(screen.getByRole('textbox', { name: 'Write a reply' }), {
      target: { value: 'Nice video' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    await waitFor(() => {
      expect(publishReply).toHaveBeenCalledWith(
        expect.objectContaining({
          text: 'Nice video',
          replyToPostIdentifier: 'post-waves',
          replyToPostName: 'alice',
          userName: 'bob',
        })
      );
    });
    expect(document.querySelector('[data-play-when-ready="true"]')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Write a reply' })).toHaveValue('');
  });

  it('keeps extra minimized videos in a sideways phone row', () => {
    const store = createStore();
    const loading = [0, 1, 2].map((index) => ({
      ...parked[1],
      id: `VIDEO:alice:clip-${index}`,
      identifier: `clip-${index}`,
      title: `Clip ${index}`,
      status: 'DOWNLOADING',
      percent: 20 + index,
      addedAt: index,
    }));
    store.set(backgroundVideosAtom, loading);
    render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <BackgroundVideoHost />
        </ThemeProvider>
      </Provider>
    );

    const rail = screen.getByTestId('background-video-rail');
    const dock = screen.getByTestId('background-video-dock');
    expect(dock.contains(rail)).toBe(true);
    for (const video of loading) {
      expect(rail).toContainElement(screen.getByText(video.title));
    }
    expect(screen.getAllByText('Fetching 42%')).toHaveLength(3);

    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    expect(css).toContain('@media (max-width: 1000px)');
    // Level with the menu button; there's no bottom bar to sit above.
    expect(css).toContain('bottom: calc(20px + var(--torq-safe-bottom))');
    expect(css).not.toContain('--torq-mobile-nav-height');
    expect(css).toContain('flex-direction: row');
    expect(css).toContain('overflow-x: auto');
    expect(css).toContain('scroll-snap-type: x mandatory');
    expect(css).toContain(':nth-of-type(2)');
  });
});
