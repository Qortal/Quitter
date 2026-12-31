import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

vi.mock('../../utils/revReadiness', () => ({
  peekReadyRev: vi.fn(),
  prepareRev: vi.fn(),
  forgetRev: vi.fn(),
  releaseRev: vi.fn(),
}));

vi.mock('../../hooks/useRevTray', () => ({
  refreshRevTray: vi.fn(),
}));

vi.mock('../../utils/openContentLink', () => ({
  openContentLink: vi.fn(),
}));

vi.mock('../../hooks/useLinkPreview', () => ({
  useLinkPreview: (url: string) => ({ kind: 'Q-App', title: url }),
}));

const pollState = vi.hoisted(() => ({ isVoting: false }));

vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => ({
    counts: {},
    total: 0,
    myOptionId: null,
    vote: async () => undefined,
    isVoting: pollState.isVoting,
  }),
}));

const likeState = vi.hoisted(() => ({
  count: 0,
  hasLiked: false,
  // Whether it is liked is still being looked up.
  loading: false,
  likers: [] as { userName: string; timestamp: number }[],
}));

vi.mock('../../hooks/useLikes', () => ({
  useLikes: () => ({
    count: likeState.count,
    likers: likeState.likers,
    isLoading: false,
  }),
}));

// Like the real hook: a like waiting for approval, or just given, shows.
vi.mock('../../hooks/useHasLiked', async () => {
  const { useAtomValue } = await import('jotai');
  const { shownLikesAtom } = await import('../../state/global/likes');
  return {
    useHasLiked: (identifier: string) => {
      const shown = useAtomValue(shownLikesAtom)[identifier];
      return {
        hasLiked: shown ? shown.liked : likeState.hasLiked,
        likePending: Boolean(shown?.pending),
        isLoading: likeState.loading,
      };
    },
  };
});

vi.mock('../../utils/postQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/postQdn')>()),
  likePost: vi.fn(async () => 'like-id'),
  unlikePost: vi.fn(async () => undefined),
}));

vi.mock('../../utils/qdnResourceSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/qdnResourceSearch')>()),
  searchQdnResources: vi.fn(async () => []),
}));

vi.mock('../../utils/qdnAttachments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/qdnAttachments')>()),
  waitForQdnResource: vi.fn(async () => true),
}));

// No one else has SuperLiked these Revs.
vi.mock('../../utils/superLikes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/superLikes')>()),
  loadPostSuperLikes: vi.fn(async () => []),
}));

// The grid's likes and replies, counted in one go.
vi.mock('../../utils/revCounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revCounts')>()),
  loadRevCounts: vi.fn(async () => ({})),
}));

vi.mock('../../utils/revReplies', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revReplies')>()),
  revReplyPrefix: vi.fn(async () => 'reply-prefix'),
  fetchRevReplies: vi.fn(async () => []),
  publishRevReply: vi.fn(),
}));

import { showError, showSuccess, useGlobal } from 'qapp-core';
import { loadRevCounts } from '../../utils/revCounts';
import { RevViewer } from '../../components/revs/RevViewer';
import {
  revEditTargetAtom,
  revSeenAtom,
  revTrayEntriesAtom,
  revViewerAtom,
  type RevViewerRequest,
} from '../../state/global/revs';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { openContentLink } from '../../utils/openContentLink';
import { hiddenUsersAtom } from '../../state/global/settings';
import { composeSeedAtom } from '../../state/global/composeSeed';
import { makeGlobalMock } from '../../test/qappCoreMock';
import {
  forgetRev,
  peekReadyRev,
  prepareRev,
  releaseRev,
  type ReadyRev,
} from '../../utils/revReadiness';
import {
  fetchRevReplies,
  publishRevReply,
  type RevReply,
} from '../../utils/revReplies';
import { resetRevReplyCache } from '../../hooks/useRevReplies';
import { searchQdnResources } from '../../utils/qdnResourceSearch';
import {
  qdnArbitraryUrl,
  waitForQdnResource,
} from '../../utils/qdnAttachments';
import { dayKey } from '../../utils/revCalendar';
import { likePost, unlikePost } from '../../utils/postQdn';
import {
  QORTAL_FULL_SCREEN_RELEASE_MS,
  resetQortalFullScreen,
} from '../../hooks/useQortalFullScreen';
import { fullScreenRequests, phoneInGo } from '../../test/goFullScreen';
import { goEndsFullScreen } from '../../test/goBack';
import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';
import {
  revPendingAtom,
  revPendingOwnerAtom,
  revPendingStoreAtom,
  revPendingSummaryAtom,
} from '../../state/global/revPending';
import { ownSuperLikesAtom } from '../../state/global/superLikes';

const NOW = Date.now();

function readyRev(name: string, identifier: string): ReadyRev {
  return {
    row: { name, identifier, created: NOW - 60_000 },
    document: {
      version: 1,
      name,
      createdAt: NOW - 60_000,
      media: {
        type: 'image',
        service: 'IMAGE',
        identifier: `${identifier}_m`,
        mimeType: 'image/webp',
        width: 1080,
        height: 1920,
      },
      poster: {
        service: 'IMAGE',
        identifier: `${identifier}_p`,
        width: 360,
        height: 640,
      },
      frame: {
        background: 'blur',
        media: { x: 540, y: 960, scale: 1, rotation: 0 },
      },
      durationMs: 6000,
      layers: [],
      mentions: [],
    },
  };
}

const revs: Record<string, ReadyRev> = {
  a1: readyRev('ann', 'a1'),
  a2: readyRev('ann', 'a2'),
  b1: readyRev('bob', 'b1'),
  // The signed-in viewer's own.
  v1: readyRev('viewer', 'v1'),
};

const request: RevViewerRequest = {
  people: [
    { name: 'ann', revs: [revs.a1.row, revs.a2.row] },
    { name: 'bob', revs: [revs.b1.row] },
  ],
};

const deleteResource = vi.fn(async () => true);
const qortalRequest = vi.fn(async () => true);
vi.stubGlobal('qortalRequest', qortalRequest);

function renderViewer(
  viewerRequest: RevViewerRequest = request,
  authName = 'viewer',
  /** Rendered beside the viewer, inside the router. */
  beside?: ReactNode
) {
  vi.mocked(useGlobal).mockReturnValue({
    ...makeGlobalMock({ authName }),
    lists: { deleteResource },
  } as unknown as ReturnType<typeof useGlobal>);
  const store = createTestStore([
    [revViewerAtom, viewerRequest],
    [revSeenAtom, {}],
    [revPendingStoreAtom, {}],
    [revPendingOwnerAtom, authName],
  ]);
  const Wrapper = jotaiWrapper(store);
  render(
    <MemoryRouter>
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <RevViewer />
        </ThemeProvider>
      </Wrapper>
      {beside}
    </MemoryRouter>
  );
  return store;
}

function tapRight() {
  const stage = screen.getByTestId('rev-viewer-stage');
  fireEvent.pointerDown(stage, { pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerUp(stage, { pointerId: 1, clientX: 0, clientY: 0 });
}

/** Lets timers (the double-tap wait, motion) run inside act. */
async function pause(ms: number) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

function doubleTap() {
  tapRight();
  tapRight();
}

/** The progress of the Rev playing now. */
function currentFill() {
  return document.querySelector(
    '[data-testid="rev-progress"] > div > div'
  ) as HTMLElement;
}

/** The Rev's photo, which jsdom never loads by itself. */
function stagePhoto() {
  return document.querySelector('[data-rev-media] img') as HTMLImageElement;
}

/** The Rev's photo has come in, so its time starts. */
function photoShows() {
  expect(stagePhoto()).not.toBeNull();
  fireEvent.load(stagePhoto());
}

function videoRev(identifier: string): ReadyRev {
  const rev = readyRev('ann', identifier);
  return {
    ...rev,
    document: {
      ...rev.document,
      media: {
        ...rev.document.media,
        type: 'video',
        service: 'VIDEO',
        mimeType: 'video/mp4',
        durationMs: 9000,
      },
      durationMs: 9000,
    },
  };
}

/** Element.animate, which jsdom lacks: every motion ends at once. */
function recordMotion() {
  const animate = vi.fn<
    (frames: Keyframe[], options: KeyframeAnimationOptions) => unknown
  >(() => ({ finished: Promise.resolve(), cancel: vi.fn() }));
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: animate,
  });
  return {
    animate,
    /** The motions played on one element, in order. */
    on: (element: Element) =>
      animate.mock.calls
        .filter((_, index) => animate.mock.contexts[index] === element)
        .map(([frames, options]) => ({ frames, options })),
    restore: () => {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    },
  };
}

function swipeDownSlowly(stage: HTMLElement) {
  fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 100 });
  return (async () => {
    for (const y of [160, 220, 280]) {
      await pause(20);
      fireEvent.pointerMove(stage, { pointerId: 1, clientX: 100, clientY: y });
    }
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 280 });
  })();
}

/** Drags across the Rev from one point to another, in a few steps. */
function swipe(from: [number, number], to: [number, number]) {
  const stage = screen.getByTestId('rev-viewer-stage');
  fireEvent.pointerDown(stage, {
    pointerId: 1,
    clientX: from[0],
    clientY: from[1],
  });
  for (const step of [0.25, 0.6, 1]) {
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      clientX: from[0] + (to[0] - from[0]) * step,
      clientY: from[1] + (to[1] - from[1]) * step,
    });
  }
  fireEvent.pointerUp(stage, { pointerId: 1, clientX: to[0], clientY: to[1] });
}

/** ann's first Rev, with a link sticker in the middle. */
function linkedRev(): ReadyRev {
  return {
    ...revs.a1,
    document: {
      ...revs.a1.document,
      layers: [
        {
          id: 'l',
          type: 'link',
          url: 'qortal://APP/Q-Share',
          variant: 0,
          z: 1,
          x: 540,
          y: 960,
          scale: 1,
          rotation: 0,
        },
      ],
    },
  };
}

/** The viewer plays ann's first Rev with a link sticker on it. */
function showLinkedRev() {
  const linked = linkedRev();
  vi.mocked(peekReadyRev).mockImplementation((identifier) =>
    identifier === 'a1' ? linked : (revs[identifier] ?? null)
  );
}

function reply(text: string, overrides: Partial<RevReply> = {}): RevReply {
  return {
    name: 'cat',
    identifier: `reply-${text}`,
    revName: 'ann',
    revIdentifier: 'a1',
    text,
    createdAt: NOW - 30_000,
    ...overrides,
  };
}

describe('RevViewer', () => {
  beforeEach(() => {
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => revs[identifier] ?? null
    );
    vi.mocked(prepareRev).mockImplementation(async (row) =>
      revs[row.identifier] ? revs[row.identifier] : null
    );
    deleteResource.mockClear();
    likeState.count = 0;
    likeState.hasLiked = false;
    likeState.likers = [];
    resetRevReplyCache();
    vi.mocked(fetchRevReplies).mockResolvedValue([]);
    vi.mocked(publishRevReply).mockReset();
  });

  it('plays the first Rev and marks it watched', async () => {
    const store = renderViewer();
    expect(screen.getByRole('button', { name: 'ann' })).toBeInTheDocument();
    await waitFor(() => expect(store.get(revSeenAtom).a1).toBeTypeOf('number'));
    expect(screen.getByText('1m')).toBeInTheDocument();
  });

  it('goes forward through a person, then on to the next person, then closes', async () => {
    const store = renderViewer();

    tapRight();
    await waitFor(() => expect(store.get(revSeenAtom).a2).toBeDefined());

    tapRight();
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();

    tapRight();
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
  });

  it('moves with the arrow keys', async () => {
    const store = renderViewer();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(store.get(revSeenAtom).a2).toBeDefined());
  });

  it('starts at the first Rev not yet watched', async () => {
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock() as unknown as ReturnType<typeof useGlobal>
    );
    const store = createTestStore([
      [revViewerAtom, request],
      [revSeenAtom, { a1: NOW }],
    ]);
    const Wrapper = jotaiWrapper(store);
    render(
      <MemoryRouter>
        <Wrapper>
          <ThemeProvider theme={createTheme()}>
            <RevViewer />
          </ThemeProvider>
        </Wrapper>
      </MemoryRouter>
    );
    await waitFor(() => expect(store.get(revSeenAtom).a2).toBeDefined());
  });

  it('says so and moves on when a Rev will not load', async () => {
    renderViewer({
      people: [
        {
          name: 'ann',
          revs: [{ name: 'ann', identifier: 'missing', created: NOW }],
        },
      ],
    });
    expect(
      await screen.findByText("This Rev isn't available right now.")
    ).toBeInTheDocument();
  });

  it('lets you delete your own Rev', async () => {
    const store = renderViewer(
      { people: [{ name: 'ann', revs: [revs.a1.row] }] },
      'ann'
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Delete Rev' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(deleteResource).toHaveBeenCalledWith([
        { name: 'ann', service: 'DOCUMENT', identifier: 'a1' },
        { name: 'ann', service: 'IMAGE', identifier: 'a1_m' },
        { name: 'ann', service: 'IMAGE', identifier: 'a1_p' },
      ])
    );
    expect(forgetRev).toHaveBeenCalledWith('a1');
    expect(showSuccess).toHaveBeenCalledWith('Rev deleted');
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
  });

  it('offers no delete on someone else’s Rev', async () => {
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Hide ann' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Delete Rev' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Edit Rev' })).toBeNull();
  });

  it('opens your own Rev in the editor to change it', async () => {
    const store = renderViewer(
      { people: [{ name: 'ann', revs: [revs.a1.row] }] },
      'ann'
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit Rev' }));
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(store.get(revEditTargetAtom)).toEqual({
      row: revs.a1.row,
      document: revs.a1.document,
    });
  });

  it('shares a Rev to the feed as a new post with its card', async () => {
    const store = renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Share to feed' })
    );
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    // The post always links Torq itself, so everyone's Torq shows the card.
    expect(store.get(composeSeedAtom)).toEqual({
      cards: ['qortal://APP/Torq/rev/ann/a1'],
    });
  });

  it('offers no sharing to the feed without a name to post as', async () => {
    renderViewer(request, '');
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Copy link' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Share to feed' })
    ).toBeNull();
  });

  it('pauses with a tap in the middle until played again', async () => {
    renderViewer();
    photoShows();
    const stage = screen.getByTestId('rev-viewer-stage');
    stage.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 600 }) as DOMRect;
    const header = screen.getByTestId('rev-viewer-header');
    await pause(60);
    const tapMiddle = async () => {
      fireEvent.pointerDown(stage, {
        pointerId: 1,
        clientX: 150,
        clientY: 300,
      });
      fireEvent.pointerUp(stage, { pointerId: 1, clientX: 150, clientY: 300 });
      await pause(320);
    };

    await tapMiddle();
    const held = currentFill().style.transform;
    await pause(250);
    expect(currentFill().style.transform).toBe(held);
    // It stays on the same Rev, with its line, avatar and name stepped
    // aside to see it whole; the buttons stay.
    expect(screen.getByRole('button', { name: 'ann' })).toBeInTheDocument();
    expect(header).not.toHaveAttribute('data-hidden');
    expect(header).toHaveAttribute('data-clear', 'true');
    // What steps aside carries the mark the header's style fades.
    expect(
      header.querySelector('[data-rev-who] [aria-label="View ann avatar"]')
    ).not.toBeNull();

    // A photo Rev shows no play or pause button, in the middle or beside.
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();

    // Another tap in the middle plays it on, and Space does both.
    await tapMiddle();
    await waitFor(() => expect(currentFill().style.transform).not.toBe(held));
    expect(header).not.toHaveAttribute('data-clear');
    fireEvent.keyDown(window, { key: ' ' });
    expect(header).toHaveAttribute('data-clear', 'true');
    const spaced = currentFill().style.transform;
    await pause(250);
    expect(currentFill().style.transform).toBe(spaced);
    fireEvent.keyDown(window, { key: ' ' });
    await waitFor(() => expect(currentFill().style.transform).not.toBe(spaced));
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
  });

  it('pauses and plays a video Rev from the button beside the sound', async () => {
    const clip = videoRev('a1');
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? clip : (revs[identifier] ?? null)
    );
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const stopVideo = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {});
    renderViewer();
    const corner = screen.getByTestId('rev-viewer-corner');
    const pauseButton = within(corner).getByRole('button', { name: 'Pause' });
    // Before the sound, in the corner beside the Rev, not over it.
    expect(
      pauseButton.compareDocumentPosition(
        within(corner).getByRole('button', { name: 'Play sound' })
      ) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    stopVideo.mockClear();
    fireEvent.click(pauseButton);
    await waitFor(() => expect(stopVideo).toHaveBeenCalled());
    const playButton = within(corner).getByRole('button', { name: 'Play' });
    expect(screen.getAllByRole('button', { name: 'Play' })).toHaveLength(1);

    fireEvent.click(playButton);
    expect(
      within(corner).getByRole('button', { name: 'Pause' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
  });

  it('keeps its name and buttons up while it plays, and clears them while held', async () => {
    renderViewer();
    const stage = screen.getByTestId('rev-viewer-stage');
    const header = screen.getByTestId('rev-viewer-header');
    await pause(400);
    expect(header).not.toHaveAttribute('data-hidden');

    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 150, clientY: 300 });
    await pause(300);
    expect(header).toHaveAttribute('data-hidden', 'true');
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 150, clientY: 300 });
    await waitFor(() => expect(header).not.toHaveAttribute('data-hidden'));
  });

  it('puts its buttons beside the Rev on a desktop and over it on a phone', async () => {
    renderViewer();
    const stage = screen.getByTestId('rev-viewer-stage');
    const actions = screen.getByTestId('rev-viewer-actions');
    expect(actions).toHaveAttribute('data-layout', 'beside');
    expect(stage).not.toContainElement(actions);
    expect(stage).not.toContainElement(
      screen.getByRole('button', { name: 'Close' })
    );
    // The progress, then who made it, at the top of the Rev.
    const header = screen.getByTestId('rev-viewer-header');
    expect(stage).toContainElement(header);
    expect(header.firstElementChild).toBe(screen.getByTestId('rev-progress'));
    expect(header).toContainElement(
      screen.getByRole('button', { name: 'View ann avatar' })
    );
    expect(header).toContainElement(
      screen.getByRole('button', { name: 'ann' })
    );
    expect(header).not.toContainElement(
      screen.getByRole('button', { name: 'All Revs' })
    );
    // Close sits beside all Revs in the top right corner, last.
    const corner = screen.getByTestId('rev-viewer-corner');
    const all = screen.getByRole('button', { name: 'All Revs' });
    const close = screen.getByRole('button', { name: 'Close' });
    expect(corner).toContainElement(all);
    expect(corner.lastElementChild).toBe(close);
    expect(close.previousElementSibling).toBe(all);
    await pause(0);
  });

  it('puts its buttons over the Rev on a phone', async () => {
    const restore = phoneInGo(['max-width: 1000px']);
    try {
      renderViewer();
      const stage = screen.getByTestId('rev-viewer-stage');
      const actions = screen.getByTestId('rev-viewer-actions');
      expect(actions).toHaveAttribute('data-layout', 'over');
      expect(stage).toContainElement(actions);
      expect(stage).toContainElement(
        screen.getByRole('button', { name: 'Close' })
      );
      expect(stage).toContainElement(
        screen.getByRole('button', { name: 'All Revs' })
      );
      // At the top: the progress, and under it the name with close and
      // all Revs beside it.
      const header = screen.getByTestId('rev-viewer-header');
      expect(header.firstElementChild).toBe(screen.getByTestId('rev-progress'));
      for (const name of ['View ann avatar', 'ann', 'All Revs', 'Close']) {
        expect(header).toContainElement(screen.getByRole('button', { name }));
      }
      // A phone moves on with swipes: no step buttons.
      expect(screen.queryByRole('button', { name: 'Next person' })).toBeNull();
      await pause(0);
    } finally {
      restore();
    }
  });

  it('steps down to the next person and up again, with its buttons and keys', async () => {
    const store = renderViewer();
    const up = screen.getByRole('button', { name: 'Previous person' });
    const down = screen.getByRole('button', { name: 'Next person' });
    expect(up).toBeDisabled();

    fireEvent.click(down);
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();
    await waitFor(() => expect(down).toBeDisabled());

    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(
      await screen.findByRole('button', { name: 'ann' })
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();

    // Down past the last person stays, unlike a tap that plays on past it.
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    await pause(100);
    expect(store.get(revViewerAtom)).not.toBeNull();
    expect(screen.getByRole('button', { name: 'bob' })).toBeInTheDocument();
  });

  it('shows every Rev on a grid and plays the one picked', async () => {
    const store = renderViewer();
    act(() => store.set(revSeenAtom, { a1: NOW }));
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    const grid = await screen.findByTestId('rev-overview');
    const playing = within(grid).getByRole('button', {
      name: 'ann, Rev 1 of 2',
    });
    expect(playing).toHaveAttribute('aria-current', 'true');
    // Not watched yet: marked, as on profiles.
    expect(
      within(grid).getByRole('button', { name: 'ann, Rev 2 of 2' })
    ).toHaveAttribute('data-unseen', 'true');

    // Escape puts the grid away, not the Revs.
    fireEvent.keyDown(grid, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('rev-overview')).toBeNull()
    );
    expect(store.get(revViewerAtom)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    fireEvent.click(
      within(await screen.findByTestId('rev-overview')).getByRole('button', {
        name: 'bob, Rev 1 of 1',
      })
    );
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('rev-overview')).toBeNull();
  });

  it('goes back to the grid from a Rev picked on it, which only its own close leaves', async () => {
    const store = renderViewer();
    // Before a pick the grid puts away to the Rev it opened over.
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    fireEvent.click(
      within(await screen.findByTestId('rev-overview')).getByRole('button', {
        name: 'Close all Revs',
      })
    );
    await waitFor(() =>
      expect(screen.queryByTestId('rev-overview')).toBeNull()
    );
    expect(store.get(revViewerAtom)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    fireEvent.click(
      within(await screen.findByTestId('rev-overview')).getByRole('button', {
        name: 'bob, Rev 1 of 1',
      })
    );
    await screen.findByRole('button', { name: 'bob' });

    // Closing the Rev, Escape too, comes back to the grid.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByTestId('rev-overview')).toBeInTheDocument();
    expect(store.get(revViewerAtom)).not.toBeNull();
    fireEvent.click(
      within(screen.getByTestId('rev-overview')).getByRole('button', {
        name: 'ann, Rev 2 of 2',
      })
    );
    await waitFor(() =>
      expect(screen.queryByTestId('rev-overview')).toBeNull()
    );
    fireEvent.keyDown(screen.getByTestId('rev-viewer'), { key: 'Escape' });
    expect(await screen.findByTestId('rev-overview')).toBeInTheDocument();

    // Reaching the end comes back too.
    fireEvent.click(
      within(screen.getByTestId('rev-overview')).getByRole('button', {
        name: 'bob, Rev 1 of 1',
      })
    );
    await screen.findByRole('button', { name: 'bob' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByTestId('rev-overview')).toBeInTheDocument();
    expect(store.get(revViewerAtom)).not.toBeNull();

    // The grid's own close leaves the Revs.
    fireEvent.click(
      within(screen.getByTestId('rev-overview')).getByRole('button', {
        name: 'Close all Revs',
      })
    );
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    // Several Revs open and close in turn: slow under a full run.
  }, 20_000);

  it('opens on the grid itself, watching nothing until a Rev is picked', async () => {
    const store = renderViewer({ ...request, openGrid: true });
    const grid = await screen.findByTestId('rev-overview');
    await pause(100);
    expect(store.get(revSeenAtom).a1).toBeUndefined();
    fireEvent.click(
      within(grid).getByRole('button', { name: 'bob, Rev 1 of 1' })
    );
    await screen.findByRole('button', { name: 'bob' });
    // Closing the Rev comes back to the grid; the grid's close leaves.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(
      within(await screen.findByTestId('rev-overview')).getByRole('button', {
        name: 'Close all Revs',
      })
    );
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    // Several Revs open and close in turn: slow under a full run.
  }, 20_000);

  it('puts your own Revs first on the grid, from the top bar while you watch others', async () => {
    const store = renderViewer();
    act(() =>
      store.set(revTrayEntriesAtom, [
        {
          name: 'viewer',
          revs: [revs.v1.row],
          newestAt: NOW,
          followed: false,
          own: true,
        },
      ])
    );
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    const grid = await screen.findByTestId('rev-overview');
    const tiles = within(grid).getAllByRole('button', {
      name: /, Rev \d+ of \d+$/,
    });
    expect(tiles.map((tile) => tile.getAttribute('aria-label'))).toEqual([
      'viewer, Rev 1 of 1',
      'ann, Rev 1 of 2',
      'ann, Rev 2 of 2',
      'bob, Rev 1 of 1',
    ]);
    // Picking one plays your Revs, as your own bubble does.
    fireEvent.click(tiles[0]);
    expect(store.get(revViewerAtom)).toEqual({
      people: [{ name: 'viewer', revs: [revs.v1.row] }],
      startIdentifier: 'v1',
      backToGrid: true,
    });
    expect(
      await screen.findByRole('button', { name: 'viewer' })
    ).toBeInTheDocument();
  });

  it('lists everyone in the top bar on the grid while your own Revs play', async () => {
    const store = renderViewer({
      people: [{ name: 'viewer', revs: [revs.v1.row] }],
    });
    act(() =>
      store.set(revTrayEntriesAtom, [
        {
          name: 'viewer',
          revs: [revs.v1.row],
          newestAt: NOW,
          followed: false,
          own: true,
        },
        {
          name: 'bob',
          revs: [revs.b1.row],
          newestAt: NOW,
          followed: false,
          own: false,
        },
        {
          name: 'ann',
          revs: [revs.a1.row, revs.a2.row],
          newestAt: NOW,
          followed: false,
          own: false,
        },
      ])
    );
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    const grid = await screen.findByTestId('rev-overview');
    const tiles = within(grid).getAllByRole('button', {
      name: /, Rev \d+ of \d+$/,
    });
    // Yours first, then the top bar in its order.
    expect(tiles.map((tile) => tile.getAttribute('aria-label'))).toEqual([
      'viewer, Rev 1 of 1',
      'ann, Rev 1 of 2',
      'ann, Rev 2 of 2',
      'bob, Rev 1 of 1',
    ]);
    // Picking someone else's plays them, then on along the bar, as their
    // bubble does.
    fireEvent.click(tiles[2]);
    expect(store.get(revViewerAtom)).toEqual({
      people: [
        { name: 'ann', revs: [revs.a1.row, revs.a2.row] },
        { name: 'bob', revs: [revs.b1.row] },
      ],
      startName: 'ann',
      startIdentifier: 'a2',
      backToGrid: true,
    });
    expect(
      await screen.findByRole('button', { name: 'ann' })
    ).toBeInTheDocument();
  });

  it('adds the rest of the top bar after the people playing', async () => {
    const store = renderViewer({
      people: [{ name: 'bob', revs: [revs.b1.row] }],
    });
    act(() =>
      store.set(revTrayEntriesAtom, [
        {
          name: 'ann',
          revs: [revs.a1.row],
          newestAt: NOW,
          followed: false,
          own: false,
        },
        {
          name: 'bob',
          revs: [revs.b1.row],
          newestAt: NOW,
          followed: false,
          own: false,
        },
      ])
    );
    const opened = store.get(revViewerAtom);
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    const grid = await screen.findByTestId('rev-overview');
    const tiles = within(grid).getAllByRole('button', {
      name: /, Rev \d+ of \d+$/,
    });
    // bob is playing, so he isn't listed twice.
    expect(tiles.map((tile) => tile.getAttribute('aria-label'))).toEqual([
      'bob, Rev 1 of 1',
      'ann, Rev 1 of 1',
    ]);
    fireEvent.click(tiles[0]);
    expect(store.get(revViewerAtom)).toBe(opened);
  });

  it('moves your own Revs up the grid when they play among others', async () => {
    const store = renderViewer({
      people: [
        { name: 'ann', revs: [revs.a1.row] },
        { name: 'viewer', revs: [revs.v1.row] },
      ],
    });
    const opened = store.get(revViewerAtom);
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    const grid = await screen.findByTestId('rev-overview');
    const tiles = within(grid).getAllByRole('button', {
      name: /, Rev \d+ of \d+$/,
    });
    expect(tiles.map((tile) => tile.getAttribute('aria-label'))).toEqual([
      'viewer, Rev 1 of 1',
      'ann, Rev 1 of 1',
    ]);
    fireEvent.click(tiles[0]);
    expect(
      await screen.findByRole('button', { name: 'viewer' })
    ).toBeInTheDocument();
    // Played where it is, in the same session.
    expect(store.get(revViewerAtom)).toBe(opened);
  });

  it('opens a link sticker without moving on', async () => {
    const linked: ReadyRev = {
      ...revs.a1,
      document: {
        ...revs.a1.document,
        layers: [
          {
            id: 'l',
            type: 'link',
            url: 'qortal://APP/Q-Share',
            variant: 0,
            z: 1,
            x: 540,
            y: 960,
            scale: 1,
            rotation: 0,
          },
        ],
      },
    };
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? linked : (revs[identifier] ?? null)
    );
    const store = renderViewer();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open qortal://APP/Q-Share' })
    );
    expect(openContentLink).toHaveBeenCalledWith(
      'qortal://APP/Q-Share',
      undefined
    );
    expect(store.get(revSeenAtom).a2).toBeUndefined();
  });

  it('opens a Torq post sticker in Torq, its reply in focus', async () => {
    const replyUrl = 'qortal://APP/Torq/post/bob/post-1/reply/reply-9';
    const linked: ReadyRev = {
      ...revs.a1,
      document: {
        ...revs.a1.document,
        layers: [
          {
            id: 'l',
            type: 'link',
            url: replyUrl,
            variant: 1,
            post: { name: 'carol', text: 'Same here', reply: true },
            z: 1,
            x: 540,
            y: 960,
            scale: 1,
            rotation: 0,
          },
        ],
      },
    };
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? linked : (revs[identifier] ?? null)
    );
    let path = '';
    function Path() {
      path = useLocation().pathname;
      return null;
    }
    const store = renderViewer(request, 'viewer', <Path />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open reply by carol' })
    );
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(path).toBe('/post/bob/post-1/reply/reply-9');
    expect(openContentLink).not.toHaveBeenCalled();
  });

  it('closes when swiped down from a sticker', async () => {
    showLinkedRev();
    const store = renderViewer();
    const sticker = await screen.findByRole('button', {
      name: 'Open qortal://APP/Q-Share',
    });
    const stage = screen.getByTestId('rev-viewer-stage');
    fireEvent.pointerDown(sticker, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    for (const y of [150, 240, 320]) {
      fireEvent.pointerMove(stage, { pointerId: 1, clientX: 100, clientY: y });
    }
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 320 });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(openContentLink).not.toHaveBeenCalled();
  });

  it('turns to the next person with a swipe straight after a link sticker', async () => {
    showLinkedRev();
    renderViewer();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open qortal://APP/Q-Share' })
    );
    swipe([600, 300], [200, 300]);
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();
  });

  it('plays the next Rev after a link sticker when moved on by key', async () => {
    showLinkedRev();
    renderViewer();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open qortal://APP/Q-Share' })
    );
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    photoShows();
    await pause(300);
    const fills = document.querySelectorAll<HTMLElement>(
      '[data-testid="rev-progress"] > div > div'
    );
    expect(fills[1].style.transform).toMatch(/^scaleX\(0\.0\d+\)$/);
  });

  it('plays on with Space after a link sticker', async () => {
    showLinkedRev();
    renderViewer();
    photoShows();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open qortal://APP/Q-Share' })
    );
    await pause(100);
    const held = currentFill().style.transform;
    await pause(100);
    expect(currentFill().style.transform).toBe(held);
    fireEvent.keyDown(window, { key: ' ' });
    await pause(150);
    expect(currentFill().style.transform).not.toBe(held);
  });

  it('opens a sticker with Enter or Space from the keyboard', async () => {
    showLinkedRev();
    renderViewer();
    const sticker = await screen.findByRole('button', {
      name: 'Open qortal://APP/Q-Share',
    });
    sticker.focus();
    fireEvent.keyDown(sticker, { key: 'Enter' });
    expect(openContentLink).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(sticker, { key: ' ' });
    expect(openContentLink).toHaveBeenCalledTimes(2);
  });

  it('hides a person in Torq from the menu', async () => {
    const store = renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Hide ann' }));
    expect(store.get(hiddenUsersAtom)).toEqual(['ann']);
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();
  });

  it('never goes back to someone hidden from the menu', async () => {
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Hide ann' }));
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Previous person' })
    ).toBeNull();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await pause(100);
    swipe([200, 300], [600, 300]);
    await pause(300);
    expect(screen.getByRole('button', { name: 'bob' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ann' })).toBeNull();
  });

  it('steps over someone hidden while watching, either way', async () => {
    const cat = readyRev('cat', 'c1');
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'c1' ? cat : (revs[identifier] ?? null)
    );
    vi.mocked(prepareRev).mockImplementation(async (row) =>
      row.identifier === 'c1' ? cat : (revs[row.identifier] ?? null)
    );
    const store = renderViewer({
      people: [
        { name: 'ann', revs: [revs.a1.row] },
        { name: 'bob', revs: [revs.b1.row] },
        { name: 'cat', revs: [cat.row] },
      ],
    });
    act(() => store.set(hiddenUsersAtom, ['bob']));
    // Fetched ahead before, but not once hidden.
    vi.mocked(prepareRev).mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Next person' }));
    expect(
      await screen.findByRole('button', { name: 'cat' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next person' })).toBeDisabled();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(
      await screen.findByRole('button', { name: 'ann' })
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(
      await screen.findByRole('button', { name: 'cat' })
    ).toBeInTheDocument();
    expect(prepareRev).not.toHaveBeenCalledWith(revs.b1.row, expect.anything());

    // Nobody shown ahead: on past the last one closes.
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
  });

  it('never steps over your own Revs', async () => {
    const store = renderViewer(request, 'bob');
    act(() => store.set(hiddenUsersAtom, ['bob']));
    fireEvent.click(screen.getByRole('button', { name: 'Next person' }));
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();
    expect(store.get(revViewerAtom)).not.toBeNull();
  });

  /** ann's Revs over two days: a1 and a2, then a3 and a4. */
  function renderDays(startIdentifier?: string) {
    const later = { a3: readyRev('ann', 'a3'), a4: readyRev('ann', 'a4') };
    const all: Record<string, ReadyRev> = { ...revs, ...later };
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => all[identifier] ?? null
    );
    vi.mocked(prepareRev).mockImplementation(
      async (row) => all[row.identifier] ?? null
    );
    const store = renderViewer({
      people: [
        { name: 'ann', revs: [revs.a1.row, revs.a2.row] },
        { name: 'ann', revs: [later.a3.row, later.a4.row] },
      ],
      days: true,
      startIdentifier,
    });
    return { store, later };
  }

  it('plays a day on into the next from its first Rev, watched or not', async () => {
    const { store } = renderDays('a2');
    act(() => store.set(revSeenAtom, { a3: NOW }));
    expect(
      screen.getByRole('button', { name: 'Next day' })
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(stagePhoto().src).toContain('a3_m'));
    // The bar shows the day it is on.
    expect(
      document.querySelectorAll('[data-testid="rev-progress"] > div')
    ).toHaveLength(2);

    // Back from a day's first Rev: the last Rev of the day before.
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => expect(stagePhoto().src).toContain('a2_m'));

    // On past the last day's last Rev, it closes.
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(stagePhoto().src).toContain('a4_m'));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
  });

  it('fetches the next day’s Revs ahead while the last of a day plays', () => {
    vi.mocked(prepareRev).mockClear();
    const { later } = renderDays('a2');
    expect(prepareRev).toHaveBeenCalledWith(later.a3.row, { soon: true });
    expect(prepareRev).toHaveBeenCalledWith(later.a4.row, { soon: true });
  });

  it('tells whoever opened it of each Rev as it comes on', async () => {
    const onShow = vi.fn();
    renderViewer({ ...request, onShow });
    expect(onShow).toHaveBeenLastCalledWith(revs.a1.row);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(onShow).toHaveBeenLastCalledWith(revs.a2.row));
  });

  it('shrinks back into the day it stopped on, once it played on to another', async () => {
    const motion = recordMotion();
    const dayCell = document.createElement('button');
    try {
      // a1 three days ago, then a2 today.
      const earlier: ReadyRev = {
        ...revs.a1,
        row: { ...revs.a1.row, created: NOW - 3 * 24 * 60 * 60 * 1000 },
      };
      const all: Record<string, ReadyRev> = { a1: earlier, a2: revs.a2 };
      vi.mocked(peekReadyRev).mockImplementation(
        (identifier) => all[identifier] ?? null
      );
      const store = renderViewer({
        people: [
          { name: 'ann', revs: [earlier.row] },
          { name: 'ann', revs: [revs.a2.row] },
        ],
        days: true,
        origin: { x: 40, y: 60 },
      });
      // The calendar, which followed it on to today.
      dayCell.setAttribute('data-rev-day', dayKey(revs.a2.row.created));
      vi.spyOn(dayCell, 'getBoundingClientRect').mockReturnValue({
        left: 180,
        top: 280,
        width: 40,
        height: 40,
      } as DOMRect);
      document.body.append(dayCell);
      const stage = screen.getByTestId('rev-viewer-stage');

      fireEvent.keyDown(window, { key: 'ArrowRight' });
      await waitFor(() => expect(stagePhoto().src).toContain('a2_m'));
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: 'Escape',
      });
      await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
      const closing = motion.on(stage);
      const [, end] = closing[closing.length - 1].frames;
      expect(end.transform).toContain('translate3d(200px, 300px, 0)');
    } finally {
      dayCell.remove();
      motion.restore();
    }
  });

  it('loads the next video ahead in a player of its own, with its poster', async () => {
    const v2 = videoRev('v2');
    const all: Record<string, ReadyRev> = { a1: revs.a1, v2 };
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => all[identifier] ?? null
    );
    vi.mocked(prepareRev).mockImplementation(
      async (row) => all[row.identifier] ?? null
    );
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    const create = vi.spyOn(document, 'createElement');
    const setImageSrc = vi.spyOn(HTMLImageElement.prototype, 'src', 'set');
    try {
      renderViewer({ people: [{ name: 'ann', revs: [revs.a1.row, v2.row] }] });
      photoShows();
      const src = qdnArbitraryUrl('ann', 'VIDEO', 'v2_m');
      const loadedAhead = () =>
        create.mock.results
          .map((result) => result.value as unknown)
          .find(
            (element): element is HTMLVideoElement =>
              element instanceof HTMLVideoElement &&
              element.getAttribute('src') === src
          );
      await waitFor(() => expect(loadedAhead()).toBeDefined());
      const ahead = loadedAhead()!;
      // Off the page, quiet, loading all it can.
      expect(ahead.isConnected).toBe(false);
      expect(ahead.muted).toBe(true);
      expect(ahead.preload).toBe('auto');
      expect(setImageSrc).toHaveBeenCalledWith(
        qdnArbitraryUrl('ann', 'IMAGE', 'v2_p')
      );

      // jsdom never starts loading it. A browser does, and once its turn
      // has come, it is let go of.
      Object.defineProperty(ahead, 'networkState', {
        value: HTMLMediaElement.NETWORK_IDLE,
      });
      const load = vi.fn();
      Object.defineProperty(ahead, 'load', { value: load });
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      await waitFor(() => expect(load).toHaveBeenCalled(), { timeout: 3000 });
      expect(ahead.hasAttribute('src')).toBe(false);
    } finally {
      play.mockRestore();
      create.mockRestore();
      setImageSrc.mockRestore();
    }
  });

  it('waits for the video on screen to be able to play through first', async () => {
    const v1 = videoRev('v1');
    const v2 = videoRev('v2');
    const all: Record<string, ReadyRev> = { v1, v2 };
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => all[identifier] ?? null
    );
    vi.mocked(prepareRev).mockImplementation(
      async (row) => all[row.identifier] ?? null
    );
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    const create = vi.spyOn(document, 'createElement');
    try {
      renderViewer({ people: [{ name: 'ann', revs: [v1.row, v2.row] }] });
      const src = qdnArbitraryUrl('ann', 'VIDEO', 'v2_m');
      const loadedAhead = () =>
        create.mock.results.some(
          ({ value }) =>
            value instanceof HTMLVideoElement &&
            value.getAttribute('src') === src
        );
      const video = document.querySelector('video')!;
      fireEvent.loadedData(video);
      await pause(50);
      // Its first frame is in, but not enough to play to the end yet.
      expect(loadedAhead()).toBe(false);
      fireEvent.canPlayThrough(video);
      await waitFor(() => expect(loadedAhead()).toBe(true));
    } finally {
      play.mockRestore();
      create.mockRestore();
    }
  });

  it('closes with the ×', async () => {
    const store = renderViewer();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    });
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it('fills the bar for a Rev that was ready before the viewer opened', async () => {
    renderViewer({ people: [{ name: 'ann', revs: [revs.a1.row] }] });
    photoShows();
    await pause(120);
    const fill = document.querySelector(
      '[data-testid="rev-progress"] > div > div'
    ) as HTMLElement;
    expect(fill.style.transform).toMatch(/^scaleX\(0\.0\d+\)$/);
  });

  it('starts a photo’s time once it shows, with a spinner until then', async () => {
    renderViewer({ people: [{ name: 'ann', revs: [revs.a1.row] }] });
    await pause(120);
    expect(currentFill().style.transform).toBe('');
    expect(screen.getByTestId('rev-media-loading')).toBeInTheDocument();

    photoShows();
    expect(screen.queryByTestId('rev-media-loading')).toBeNull();
    await pause(120);
    expect(currentFill().style.transform).toMatch(/^scaleX\(0\.0\d+\)$/);
  });

  it('loads a photo again once the node has it, rather than leaving it blurred', async () => {
    vi.mocked(waitForQdnResource).mockClear();
    renderViewer({ people: [{ name: 'ann', revs: [revs.a1.row] }] });
    const first = stagePhoto().getAttribute('src');
    fireEvent.error(stagePhoto());
    await waitFor(() =>
      expect(stagePhoto().getAttribute('src')).toBe(`${first}&retry=1`)
    );
    expect(waitForQdnResource).toHaveBeenCalledWith(
      'ann',
      'IMAGE',
      'a1_m',
      expect.anything()
    );
    expect(
      screen.queryByText("This Rev isn't available right now.")
    ).toBeNull();

    photoShows();
    await pause(120);
    expect(currentFill().style.transform).toMatch(/^scaleX\(0\.0\d+\)$/);
  });

  it('fills a photo’s bar when moving on early', async () => {
    renderViewer({
      people: [{ name: 'ann', revs: [revs.a1.row, revs.a2.row] }],
    });
    await pause(100);
    tapRight();
    await pause(320);
    const [first] = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid="rev-progress"] > div > div'
      )
    );
    expect(first.style.transform).toBe('scaleX(1)');
  });

  it('keeps a skipped video’s bar where it got to', async () => {
    const clip: ReadyRev = {
      ...revs.a1,
      document: {
        ...revs.a1.document,
        media: {
          ...revs.a1.document.media,
          type: 'video',
          service: 'VIDEO',
          mimeType: 'video/mp4',
          durationMs: 9000,
        },
        durationMs: 9000,
      },
    };
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? clip : (revs[identifier] ?? null)
    );
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    renderViewer({
      people: [{ name: 'ann', revs: [revs.a1.row, revs.a2.row] }],
    });
    const video = document.querySelector('video')!;
    Object.defineProperty(video, 'duration', { value: 9 });
    Object.defineProperty(video, 'currentTime', { value: 3, writable: true });
    await pause(60);
    tapRight();
    await pause(320);
    const [first] = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid="rev-progress"] > div > div'
      )
    );
    expect(first.style.transform).toBe(`scaleX(${3 / 9})`);
  });

  it('fills the bar for a video that does not say how long it is', async () => {
    const clip: ReadyRev = {
      ...revs.a1,
      document: {
        ...revs.a1.document,
        media: {
          ...revs.a1.document.media,
          type: 'video',
          service: 'VIDEO',
          mimeType: 'video/webm',
          durationMs: 9000,
        },
        durationMs: 9000,
      },
    };
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? clip : (revs[identifier] ?? null)
    );
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    renderViewer({ people: [{ name: 'ann', revs: [revs.a1.row] }] });
    const video = document.querySelector('video')!;
    // WebM from phones and browsers: no length until fully loaded.
    Object.defineProperty(video, 'duration', { value: Infinity });
    Object.defineProperty(video, 'currentTime', { value: 3, writable: true });
    await pause(80);
    const fill = document.querySelector(
      '[data-testid="rev-progress"] > div > div'
    ) as HTMLElement;
    expect(fill.style.transform).toBe(`scaleX(${3 / 9})`);
  });

  it('goes back with a tap on the left and on with one on the right', async () => {
    const store = renderViewer();
    const stage = screen.getByTestId('rev-viewer-stage');
    stage.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 600 }) as DOMRect;
    const tapAt = async (x: number) => {
      fireEvent.pointerDown(stage, { pointerId: 1, clientX: x, clientY: 300 });
      fireEvent.pointerUp(stage, { pointerId: 1, clientX: x, clientY: 300 });
      await pause(320);
    };
    await tapAt(280);
    await waitFor(() => expect(store.get(revSeenAtom).a2).toBeDefined());
    await tapAt(20);
    expect(screen.getByRole('button', { name: 'ann' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
  });

  it('closes with a click around the Rev', async () => {
    const store = renderViewer();
    fireEvent.click(screen.getByTestId('rev-viewer-surround'));
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
  });

  it('puts the replies away first when clicked around', async () => {
    const store = renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    await screen.findByTestId('rev-replies-sheet');
    fireEvent.click(screen.getByTestId('rev-viewer-surround'));
    await waitFor(() =>
      expect(screen.queryByTestId('rev-replies-sheet')).toBeNull()
    );
    expect(store.get(revViewerAtom)).not.toBeNull();
    fireEvent.click(screen.getByTestId('rev-viewer-surround'));
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
  });

  it('closes when swiped down', async () => {
    const store = renderViewer();
    swipe([100, 100], [100, 320]);
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
  });

  it('springs back from a short swipe down', async () => {
    const store = renderViewer();
    const stage = screen.getByTestId('rev-viewer-stage');
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 100, clientY: 120 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 100, clientY: 140 });
    // Held still before letting go: a slow, short drag, not a flick (a
    // quick flick down closes, however short).
    await pause(150);
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 140 });
    await pause(300);
    expect(store.get(revViewerAtom)).not.toBeNull();
  });

  it('turns to the next person when swiped sideways', async () => {
    renderViewer();
    swipe([600, 300], [200, 300]);
    expect(
      await screen.findByRole('button', { name: 'bob' })
    ).toBeInTheDocument();
  });

  it('does not turn back past the first person', async () => {
    renderViewer();
    swipe([200, 300], [600, 300]);
    await pause(300);
    expect(screen.getByRole('button', { name: 'ann' })).toBeInTheDocument();
  });

  it('fetches a Rev not ready yet ahead of the background, showing its poster and progress', async () => {
    const slow = { name: 'ann', identifier: 'slow', created: NOW };
    vi.mocked(prepareRev).mockImplementation((row, options) => {
      if (row.identifier !== 'slow')
        return Promise.resolve(revs[row.identifier]);
      options?.onProgress?.(42);
      return new Promise(() => {});
    });
    renderViewer({
      people: [{ name: 'ann', revs: [slow, revs.a1.row, revs.a2.row] }],
    });
    expect(prepareRev).toHaveBeenCalledWith(
      slow,
      expect.objectContaining({ urgent: true })
    );
    expect(await screen.findByText('42%')).toBeInTheDocument();
    const poster = document.querySelector<HTMLImageElement>(
      '[data-testid="rev-viewer-stage"] img'
    );
    expect(poster?.src).toContain('slow_p');
    // This person's next Revs come next, ahead of the background, but only
    // the one on screen goes past the limit on downloads at once.
    expect(prepareRev).toHaveBeenCalledWith(revs.a1.row, { soon: true });
    expect(prepareRev).toHaveBeenCalledWith(revs.a2.row, { soon: true });
  });

  it('lets go of a Rev not ready yet once it moves past it', async () => {
    const slow = { name: 'ann', identifier: 'slow', created: NOW };
    vi.mocked(prepareRev).mockImplementation((row) =>
      row.identifier === 'slow'
        ? new Promise(() => {})
        : Promise.resolve(revs[row.identifier])
    );
    const store = renderViewer({
      people: [{ name: 'ann', revs: [slow, revs.a1.row] }],
    });
    expect(releaseRev).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(store.get(revSeenAtom).a1).toBeDefined());
    expect(releaseRev).toHaveBeenCalledWith('slow');
  });

  it('lets you delete your own Rev that will not load, by what a search lists for it', async () => {
    vi.mocked(searchQdnResources).mockImplementation(async (_lists, params) =>
      params.service === 'IMAGE'
        ? ([
            { name: 'ann', service: 'IMAGE', identifier: 'missing_m' },
            { name: 'ann', service: 'IMAGE', identifier: 'missing_p' },
          ] as Awaited<ReturnType<typeof searchQdnResources>>)
        : []
    );
    const store = renderViewer(
      {
        people: [
          {
            name: 'ann',
            revs: [{ name: 'ann', identifier: 'missing', created: NOW }],
          },
        ],
      },
      'ann'
    );
    await screen.findByText("This Rev isn't available right now.");
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Delete Rev' })
    ).toBeInTheDocument();
    // There is nothing of it to edit.
    expect(screen.queryByRole('menuitem', { name: 'Edit Rev' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Rev' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(deleteResource).toHaveBeenCalledWith([
        { name: 'ann', service: 'DOCUMENT', identifier: 'missing' },
        { name: 'ann', service: 'IMAGE', identifier: 'missing_m' },
        { name: 'ann', service: 'IMAGE', identifier: 'missing_p' },
      ])
    );
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(searchQdnResources).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        identifier: 'missing_',
        prefix: true,
        name: 'ann',
      }),
      { fresh: true }
    );
    vi.mocked(searchQdnResources).mockResolvedValue([]);
  });

  it('says so over a video that stops loading again, then moves on', async () => {
    const clip = videoRev('a1');
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? clip : (revs[identifier] ?? null)
    );
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    renderViewer();
    const video = () => document.querySelector('video')!;
    // It loads again once the node has it, in case it was still unpacking.
    fireEvent.error(video());
    await waitFor(() => expect(video().getAttribute('src')).toMatch(/retry=1/));
    expect(
      screen.queryByText("This Rev isn't available right now.")
    ).toBeNull();

    fireEvent.error(video());
    expect(
      await screen.findByText("This Rev isn't available right now.")
    ).toBeInTheDocument();
    expect(document.querySelector('video')).toBeInTheDocument();
  });

  it('plays muted at once when the device refuses sound without a tap', async () => {
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' || identifier === 'a2'
        ? videoRev(identifier)
        : (revs[identifier] ?? null)
    );
    // Like Android's WebView: sound needs a tap, muted video doesn't.
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockImplementation(function (this: HTMLMediaElement) {
        return this.muted
          ? Promise.resolve()
          : Promise.reject(new DOMException('No tap', 'NotAllowedError'));
      });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Play sound' }));
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();

    // The next video starts on its own, with no tap to allow sound.
    play.mockClear();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Play sound' })).toBeVisible()
    );
    const video = document.querySelector('video')!;
    expect(video.muted).toBe(true);
    // Tried again muted, straight away: it doesn't sit frozen.
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  });

  it('holds the Rev while a poll vote waits for Hub', async () => {
    const polled = readyRev('ann', 'a1');
    polled.document.layers = [
      {
        id: 'p',
        type: 'poll',
        question: 'Tea?',
        options: [
          { id: 'y', text: 'Yes' },
          { id: 'n', text: 'No' },
        ],
        variant: 0,
        z: 1,
        x: 540,
        y: 960,
        scale: 1,
        rotation: 0,
      },
    ];
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? polled : (revs[identifier] ?? null)
    );
    pollState.isVoting = true;
    try {
      renderViewer();
      await pause(60);
      const held = currentFill().style.transform;
      await pause(200);
      expect(currentFill().style.transform).toBe(held);
    } finally {
      pollState.isVoting = false;
    }
  });

  it('closes at once when you delete your own Rev, before Hub has answered', async () => {
    let answer: (value: boolean) => void = () => undefined;
    deleteResource.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (answer = resolve))
    );
    const store = renderViewer(
      { people: [{ name: 'ann', revs: [revs.a1.row] }] },
      'ann'
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Delete Rev' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(deleteResource).toHaveBeenCalledTimes(1);
    expect(showSuccess).not.toHaveBeenCalledWith('Rev deleted');

    await act(async () => answer(true));
    await waitFor(() =>
      expect(showSuccess).toHaveBeenCalledWith('Rev deleted')
    );
    expect(forgetRev).toHaveBeenCalledWith('a1');
  });

  it('keeps the Rev its size while the keyboard is up', async () => {
    renderViewer();
    const layer = screen.getByTestId('rev-viewer-stage')
      .firstElementChild as HTMLElement;
    await waitFor(() => expect(layer.style.bottom).toBe('auto'));
    expect(layer.style.height).toMatch(/px$/);
  });

  it('opens and closes on a phone without rounding its corners', async () => {
    const restore = phoneInGo(['max-width: 1000px']);
    const motion = recordMotion();
    try {
      const store = renderViewer({ ...request, origin: { x: 40, y: 60 } });
      const stage = screen.getByTestId('rev-viewer-stage');
      const [opening] = motion.on(stage);
      // It fades in as it grows, so its square corners don't show small.
      expect(opening.frames[0]).toMatchObject({ opacity: 0 });
      const rounded = (frames: Keyframe[]) =>
        frames.some((frame) => 'borderRadius' in frame);
      expect(rounded(opening.frames)).toBe(false);

      await swipeDownSlowly(stage);
      expect(stage.style.borderRadius).toBe('');
      await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
      const closing = motion.on(stage);
      expect(rounded(closing[closing.length - 1].frames)).toBe(false);
    } finally {
      motion.restore();
      restore();
    }
  });

  it('carries a swipe down on at the speed it was let go', async () => {
    const motion = recordMotion();
    try {
      const store = renderViewer();
      const stage = screen.getByTestId('rev-viewer-stage');
      Object.defineProperty(stage, 'offsetHeight', { value: 800 });
      await swipeDownSlowly(stage);
      await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
      const closing = motion.on(stage);
      const { easing } = closing[closing.length - 1].options;
      // Not an ease-in, which would stop it dead and speed up again: the
      // curve leaves already moving.
      const [x1, y1] = String(easing)
        .slice('cubic-bezier('.length, -1)
        .split(',')
        .map(Number);
      expect(x1).toBe(0.2);
      expect(y1).toBeGreaterThan(0);
    } finally {
      motion.restore();
    }
  });

  it('draws the photos stuck on a Rev from the node', async () => {
    const withPhoto: ReadyRev = {
      ...revs.a1,
      document: {
        ...revs.a1.document,
        layers: [
          {
            id: 'p',
            type: 'image',
            identifier: 'a1_i0',
            width: 1080,
            height: 720,
            z: 1,
            x: 540,
            y: 960,
            scale: 0.6,
            rotation: 0,
          },
        ],
      },
    };
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? withPhoto : (revs[identifier] ?? null)
    );
    renderViewer();
    await waitFor(() =>
      expect(document.querySelector('[data-rev-photo] img')).toHaveAttribute(
        'src',
        '/arbitrary/IMAGE/ann/a1_i0?async=true'
      )
    );
  });
});

describe('RevViewer double taps', () => {
  beforeEach(() => {
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => revs[identifier] ?? null
    );
    likeState.count = 0;
    likeState.hasLiked = false;
    likeState.likers = [];
    resetRevReplyCache();
    vi.mocked(fetchRevReplies).mockResolvedValue([]);
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'performance',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function press(kind: 'pointerDown' | 'pointerUp', x = 280) {
    fireEvent[kind](screen.getByTestId('rev-viewer-stage'), {
      pointerId: 1,
      clientX: x,
      clientY: 300,
    });
  }

  function wait(ms: number) {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  it('counts from the first lift to the second press, as Android does', () => {
    const store = renderViewer();
    screen.getByTestId('rev-viewer-stage').getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 600 }) as DOMRect;
    // A relaxed double tap: 320 ms from lift to lift, which used to be
    // two taps (two skips), and is a like.
    press('pointerDown');
    wait(90);
    press('pointerUp');
    wait(200);
    press('pointerDown');
    wait(120);
    press('pointerUp');
    expect(store.get(revPendingAtom).likes.a1).toMatchObject({ liked: true });
    expect(screen.getAllByTestId('rev-heart-burst')).toHaveLength(1);

    // A third tap straight after pops another heart instead of skipping.
    wait(100);
    press('pointerDown');
    wait(80);
    press('pointerUp');
    expect(screen.getAllByTestId('rev-heart-burst')).toHaveLength(2);
    wait(600);
    expect(store.get(revSeenAtom).a2).toBeUndefined();

    // A press after the window is a tap of its own: on the right, it skips.
    press('pointerDown');
    wait(80);
    press('pointerUp');
    wait(310);
    press('pointerDown');
    wait(80);
    press('pointerUp');
    wait(310);
    expect(store.get(revSeenAtom).a2).toBeDefined();
  });
});

describe('RevViewer likes', () => {
  beforeEach(() => {
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => revs[identifier] ?? null
    );
    qortalRequest.mockClear();
    vi.mocked(showError).mockClear();
    vi.mocked(likePost).mockClear();
    vi.mocked(unlikePost).mockClear();
    likeState.count = 0;
    likeState.hasLiked = false;
    likeState.likers = [];
    resetRevReplyCache();
    vi.mocked(fetchRevReplies).mockResolvedValue([]);
  });

  it('likes on a double tap, with a heart where it was tapped', async () => {
    const store = renderViewer();
    doubleTap();
    expect(screen.getByTestId('rev-heart-burst')).toBeInTheDocument();
    // The like waits with the others; Hub isn't asked while watching.
    expect(store.get(revPendingAtom).likes.a1).toMatchObject({
      revIdentifier: 'a1',
      revName: 'ann',
      liked: true,
    });
    expect(qortalRequest).not.toHaveBeenCalled();
    // A double tap is a like, not two skips.
    await pause(320);
    expect(store.get(revSeenAtom).a2).toBeUndefined();
  });

  it('never takes a like back on a double tap', async () => {
    likeState.hasLiked = true;
    const store = renderViewer();
    doubleTap();
    expect(screen.getByTestId('rev-heart-burst')).toBeInTheDocument();
    await pause(50);
    expect(store.get(revPendingAtom).likes).toEqual({});
  });

  it('asks right away from the heart button, holding the Rev meanwhile', async () => {
    let accept: (value: string) => void = () => undefined;
    vi.mocked(likePost).mockImplementationOnce(
      () => new Promise<string>((resolve) => (accept = resolve))
    );
    const store = renderViewer();
    await pause(120);
    const heart = screen.getByRole('button', { name: 'Like' });
    fireEvent.click(heart);
    expect(likePost).toHaveBeenCalledWith(
      'a1',
      expect.anything(),
      'viewer',
      undefined
    );
    // Nothing waits for later, and the Rev holds still while Qortal asks.
    expect(store.get(revPendingAtom).likes).toEqual({});
    expect(heart).toHaveAttribute('aria-busy', 'true');
    const fill = document.querySelector(
      '[data-testid="rev-progress"] > div > div'
    ) as HTMLElement;
    await pause(60);
    const held = fill.style.transform;
    await pause(300);
    expect(fill.style.transform).toBe(held);

    await act(async () => accept('like-id'));
    expect(
      await screen.findByRole('button', { name: 'Unlike' })
    ).toHaveAttribute('aria-pressed', 'true');
    // Nothing to ask for when it closes.
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(store.get(revPendingSummaryAtom)).toBeNull();
  });

  it("takes the keyboard back from Hub's prompt once the heart is answered", async () => {
    let accept: (value: string) => void = () => undefined;
    vi.mocked(likePost).mockImplementationOnce(
      () => new Promise<string>((resolve) => (accept = resolve))
    );
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
    try {
      const store = renderViewer();
      await pause(120);
      fireEvent.click(screen.getByRole('button', { name: 'Like' }));
      // Hub's prompt takes the keyboard while it asks.
      hasFocus.mockReturnValue(false);
      expect(focus).not.toHaveBeenCalled();
      await act(async () => accept('like-id'));
      await screen.findByRole('button', { name: 'Unlike' });
      expect(focus).toHaveBeenCalledTimes(1);
      // The arrow keys turn Revs again.
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      await waitFor(() => expect(store.get(revSeenAtom).a2).toBeDefined());
    } finally {
      hasFocus.mockRestore();
      focus.mockRestore();
    }
  });

  it('takes a like back with the heart right away', async () => {
    likeState.hasLiked = true;
    renderViewer();
    const heart = screen.getByRole('button', { name: 'Unlike' });
    expect(heart).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(heart);
    await waitFor(() =>
      expect(unlikePost).toHaveBeenCalledWith(
        'a1',
        expect.anything(),
        'viewer',
        deleteResource
      )
    );
    expect(await screen.findByRole('button', { name: 'Like' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('puts the heart back quietly when Qortal is declined', async () => {
    likeState.hasLiked = true;
    let decline: (error: unknown) => void = () => {};
    vi.mocked(unlikePost).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          decline = reject;
        })
    );
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Unlike' }));
    // Taken back at once, and held until Hub answers.
    const heart = await screen.findByRole('button', { name: 'Like' });
    expect(heart).toBeDisabled();
    decline(new Error('User declined request'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Unlike' })).toBeEnabled()
    );
    expect(showError).not.toHaveBeenCalled();
  });

  it('shows a Rev like at once, then solid when Qortal answers', async () => {
    let save: () => void = () => {};
    vi.mocked(likePost).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          save = () => resolve('saved');
        })
    );
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    const heart = await screen.findByRole('button', { name: 'Unlike' });
    expect(heart).toBeDisabled();
    expect(heart).toHaveAttribute('aria-busy', 'true');
    save();
    await waitFor(() => expect(heart).toBeEnabled());
    expect(heart).not.toHaveAttribute('aria-busy');
  });

  it('notes a Rev like that failed and puts the heart back', async () => {
    vi.mocked(likePost).mockRejectedValueOnce(new Error('Upload failed'));
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith("Couldn't like this Rev.")
    );
    expect(screen.getByRole('button', { name: 'Like' })).toBeEnabled();
  });

  it('takes back a double-tap like with the heart, without asking', async () => {
    const store = renderViewer();
    doubleTap();
    const heart = await screen.findByRole('button', { name: 'Unlike' });
    fireEvent.click(heart);
    expect(store.get(revPendingAtom).likes).toEqual({});
    expect(unlikePost).not.toHaveBeenCalled();
    expect(likePost).not.toHaveBeenCalled();
  });

  it('asks for every like at once when it closes', async () => {
    const store = renderViewer();
    doubleTap();
    expect(store.get(revPendingSummaryAtom)).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(store.get(revPendingSummaryAtom)).toEqual({ auto: true });
  });

  it('takes the whole screen in GO until it closes', async () => {
    resetQortalFullScreen();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('coarse'),
          media: query,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
        }) as unknown as MediaQueryList
    );
    try {
      const store = renderViewer();
      const fullScreen = () =>
        (qortalRequest.mock.calls as unknown as [Record<string, unknown>][])
          .map(([call]) => call)
          .filter((call) => call.action === 'SET_FULL_SCREEN')
          .map((call) => call.enabled);
      expect(fullScreen()).toEqual([true]);
      // Another Rev opened from a link keeps it full screen.
      act(() => {
        store.set(revViewerAtom, {
          people: [{ name: 'bob', revs: [revs.b1.row] }],
        });
      });
      await pause(0);
      expect(fullScreen()).toEqual([true]);
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: 'Escape',
      });
      await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
      await waitFor(() => expect(fullScreen()).toEqual([true, false]));
    } finally {
      vi.mocked(window.matchMedia).mockRestore();
    }
  });

  it('closes on Android Back in GO, and closes the photo first', async () => {
    const restore = phoneInGo(['max-width: 1000px']);
    qortalRequest.mockClear();
    try {
      const store = renderViewer();
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);
      fireEvent.click(screen.getByRole('button', { name: 'View ann avatar' }));
      expect(await screen.findByAltText('Photo 1')).toBeInTheDocument();
      // Back ends full screen in GO, which then tells the app.
      goEndsFullScreen();
      await waitFor(() => expect(screen.queryByAltText('Photo 1')).toBeNull());
      expect(store.get(revViewerAtom)).not.toBeNull();
      // The Rev under the photo has the whole screen again.
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, true])
      );
      goEndsFullScreen();
      await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
      await pause(QORTAL_FULL_SCREEN_RELEASE_MS + 10);
      expect(fullScreenRequests(qortalRequest)).toEqual([true, true]);
    } finally {
      restore();
    }
  });

  it('puts the replies away on Android Back in GO, then closes', async () => {
    const restore = phoneInGo(['max-width: 1000px']);
    qortalRequest.mockClear();
    try {
      const store = renderViewer();
      fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
      await screen.findByTestId('rev-replies-sheet');
      goEndsFullScreen();
      await waitFor(() =>
        expect(screen.queryByTestId('rev-replies-sheet')).toBeNull()
      );
      expect(store.get(revViewerAtom)).not.toBeNull();
      // The Rev has the whole screen again, so the next Back comes here.
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, true])
      );
      goEndsFullScreen();
      await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    } finally {
      restore();
    }
  });

  it('closes the menu, then the delete question, on Android Back in GO', async () => {
    const restore = phoneInGo(['max-width: 1000px']);
    qortalRequest.mockClear();
    try {
      const store = renderViewer(
        { people: [{ name: 'ann', revs: [revs.a1.row] }] },
        'ann'
      );
      fireEvent.click(screen.getByRole('button', { name: 'More' }));
      await screen.findByRole('menuitem', { name: 'Delete Rev' });
      goEndsFullScreen();
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
      expect(store.get(revViewerAtom)).not.toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'More' }));
      fireEvent.click(
        await screen.findByRole('menuitem', { name: 'Delete Rev' })
      );
      await screen.findByText('Delete this Rev?');
      goEndsFullScreen();
      await waitFor(() =>
        expect(screen.queryByText('Delete this Rev?')).toBeNull()
      );
      expect(store.get(revViewerAtom)).not.toBeNull();
      expect(deleteResource).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, true, true])
      );
    } finally {
      restore();
    }
  });

  it('cancels deleting a reply on Android Back in GO, keeping the replies', async () => {
    const restore = phoneInGo(['max-width: 1000px']);
    vi.mocked(fetchRevReplies).mockResolvedValue([
      reply('Oops', { name: 'viewer', identifier: 'mine' }),
    ]);
    try {
      const store = renderViewer();
      fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
      fireEvent.click(
        await screen.findByRole('button', { name: 'Delete reply' })
      );
      await screen.findByText('Delete this reply?');
      goEndsFullScreen();
      await waitFor(() =>
        expect(screen.queryByText('Delete this reply?')).toBeNull()
      );
      expect(screen.getByTestId('rev-replies-sheet')).toBeInTheDocument();
      expect(store.get(revViewerAtom)).not.toBeNull();
      expect(deleteResource).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('waits until it closes when a link opens another Rev', async () => {
    const store = renderViewer();
    doubleTap();
    // A Hub notification opens bob's Rev while ann's is playing.
    act(() => {
      store.set(revViewerAtom, {
        people: [{ name: 'bob', revs: [revs.b1.row] }],
        fromLink: true,
      });
    });
    await pause(0);
    expect(store.get(revPendingSummaryAtom)).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(store.get(revPendingSummaryAtom)).toEqual({ auto: true });
  });

  it('asks for nothing when nothing was liked', async () => {
    const store = renderViewer();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(store.get(revPendingSummaryAtom)).toBeNull();
  });

  it('needs someone signed in to like', async () => {
    const store = renderViewer(request, '');
    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    expect(showError).toHaveBeenCalledWith(
      'Sign in with a Qortal name to like a Rev.'
    );
    doubleTap();
    expect(store.get(revPendingAtom).likes).toEqual({});
    expect(likePost).not.toHaveBeenCalled();
  });

  it('likes with the emoji the Rev picked', async () => {
    const fire = readyRev('ann', 'f1');
    fire.document.likeEmoji = '🔥';
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'f1' ? fire : (revs[identifier] ?? null)
    );
    const store = renderViewer({
      people: [{ name: 'ann', revs: [fire.row] }],
    });
    const heart = screen.getByRole('button', { name: 'Like' });
    expect(within(heart).getByTestId('like-emoji')).toHaveTextContent('🔥');
    doubleTap();
    expect(screen.getByTestId('rev-heart-burst')).toHaveTextContent('🔥');
    // The summary shows it too.
    expect(store.get(revPendingAtom).likes.f1).toMatchObject({
      liked: true,
      emoji: '🔥',
    });
  });

  it('waits for the Rev to load before a double tap likes it', async () => {
    const slow = { name: 'ann', identifier: 'slow', created: NOW };
    vi.mocked(prepareRev).mockImplementation(() => new Promise(() => {}));
    const store = renderViewer({ people: [{ name: 'ann', revs: [slow] }] });
    doubleTap();
    expect(screen.getByTestId('rev-heart-burst')).toBeInTheDocument();
    expect(store.get(revPendingAtom).likes).toEqual({});
  });

  it('waits to know whether the Rev is liked before liking it', async () => {
    likeState.loading = true;
    try {
      const store = renderViewer();
      doubleTap();
      // The heart still pops, but a like that may be saved already isn't
      // queued again, and the heart can't flip a state it doesn't know.
      expect(screen.getByTestId('rev-heart-burst')).toBeInTheDocument();
      expect(store.get(revPendingAtom).likes).toEqual({});
      expect(screen.getByRole('button', { name: 'Like' })).toBeDisabled();
    } finally {
      likeState.loading = false;
    }
  });

  it('leaves the like to the heart while it is asking', async () => {
    let accept: (value: string) => void = () => undefined;
    vi.mocked(likePost).mockImplementationOnce(
      () => new Promise<string>((resolve) => (accept = resolve))
    );
    const store = renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    doubleTap();
    expect(store.get(revPendingAtom).likes).toEqual({});
    await act(async () => accept('like-id'));
    expect(await screen.findByRole('button', { name: 'Unlike' })).toBeEnabled();
    // Nothing is asked for again after watching.
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(store.get(revPendingSummaryAtom)).toBeNull();
  });

  it('shows everyone how many people liked it', async () => {
    likeState.count = 12;
    renderViewer();
    expect(screen.getByTestId('rev-viewer-actions')).toHaveTextContent('12');
    await pause(0);
  });

  it('shows the author who liked their Rev instead of liking it', async () => {
    likeState.count = 2;
    likeState.likers = [
      { userName: 'cat', timestamp: NOW },
      { userName: 'dan', timestamp: NOW },
    ];
    const store = renderViewer(
      { people: [{ name: 'ann', revs: [revs.a1.row] }] },
      'ann'
    );
    // A heart still pops on your own Rev, but it isn't a like.
    doubleTap();
    expect(screen.getByTestId('rev-heart-burst')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Likes (2)' }));
    const sheet = await screen.findByTestId('rev-replies-sheet');
    expect(sheet).toHaveTextContent('cat');
    expect(sheet).toHaveTextContent('dan');
    expect(store.get(revPendingAtom).likes).toEqual({});
  });
});

describe('RevViewer replies', () => {
  beforeEach(() => {
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => revs[identifier] ?? null
    );
    deleteResource.mockClear();
    likeState.count = 0;
    likeState.hasLiked = false;
    likeState.likers = [];
    resetRevReplyCache();
    vi.mocked(fetchRevReplies).mockResolvedValue([]);
    vi.mocked(publishRevReply).mockReset();
  });

  it('opens the replies when swiped up, and pauses the Rev', async () => {
    vi.mocked(fetchRevReplies).mockResolvedValue([reply('Lovely!')]);
    const store = renderViewer();
    swipe([100, 500], [100, 300]);
    const sheet = await screen.findByTestId('rev-replies-sheet');
    expect(await screen.findByText('Lovely!')).toBeInTheDocument();
    expect(sheet).toHaveTextContent('cat');
    expect(fetchRevReplies).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { name: 'ann', identifier: 'a1' },
      expect.anything()
    );
    // Tapping the Rev now puts the sheet away instead of skipping.
    tapRight();
    await pause(320);
    expect(store.get(revSeenAtom).a2).toBeUndefined();
    expect(screen.queryByTestId('rev-replies-sheet')).toBeNull();
  });

  it('sends a reply and shows it straight away', async () => {
    let finish: (value: RevReply) => void = () => undefined;
    vi.mocked(publishRevReply).mockImplementation(
      () => new Promise<RevReply>((resolve) => (finish = resolve))
    );
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    const box = await screen.findByRole('textbox', { name: 'Reply' });
    fireEvent.change(box, { target: { value: 'So good' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));

    expect(await screen.findByText('So good')).toBeInTheDocument();
    expect(screen.getByText('Sending…')).toBeInTheDocument();
    expect(publishRevReply).toHaveBeenCalledWith(
      expect.objectContaining({
        userName: 'viewer',
        rev: { name: 'ann', identifier: 'a1' },
        text: 'So good',
      })
    );
    await act(async () => {
      finish(reply('So good', { name: 'viewer', identifier: 'r-1' }));
    });
    expect(screen.queryByText('Sending…')).toBeNull();
    expect(box).toHaveValue('');
  });

  it('keeps the words when a reply fails', async () => {
    vi.mocked(publishRevReply).mockRejectedValue(new Error('Declined'));
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    const box = await screen.findByRole('textbox', { name: 'Reply' });
    fireEvent.change(box, { target: { value: 'Try me' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(box).toHaveValue('Try me'));
    expect(screen.queryByText('Sending…')).toBeNull();
  });

  it('keeps a quick reaction waiting with the likes', async () => {
    const store = renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    fireEvent.click(await screen.findByRole('button', { name: 'React 🔥' }));
    expect(store.get(revPendingAtom).reactions).toEqual([
      expect.objectContaining({
        revIdentifier: 'a1',
        revName: 'ann',
        emoji: '🔥',
      }),
    ]);
    expect(publishRevReply).not.toHaveBeenCalled();
    const sheet = screen.getByTestId('rev-replies-sheet');
    const waiting = await within(sheet).findByText('Waiting for approval');
    expect(waiting.closest('[data-pending]')).toHaveTextContent('viewer');
    expect(waiting.closest('[data-pending]')).toHaveTextContent('🔥');

    // It can be taken back before it is saved.
    fireEvent.click(
      within(sheet).getByRole('button', { name: 'Take back reaction' })
    );
    expect(store.get(revPendingAtom).reactions).toEqual([]);
    await waitFor(() =>
      expect(within(sheet).queryByText('Waiting for approval')).toBeNull()
    );
  });

  it('opens with the replies showing from a reply alert', async () => {
    renderViewer({
      people: [{ name: 'ann', revs: [revs.a1.row] }],
      startIdentifier: 'a1',
      fromLink: true,
      openReplies: true,
    });
    expect(await screen.findByTestId('rev-replies-sheet')).toBeInTheDocument();
    expect(await screen.findByText('No replies yet')).toBeInTheDocument();
  });

  it('lets you delete your own reply', async () => {
    vi.mocked(fetchRevReplies).mockResolvedValue([
      reply('Oops', { name: 'viewer', identifier: 'mine' }),
      reply('Not mine'),
    ]);
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    expect(await screen.findByText('Oops')).toBeInTheDocument();
    const deletes = screen.getAllByRole('button', { name: 'Delete reply' });
    expect(deletes).toHaveLength(1);
    fireEvent.click(deletes[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(deleteResource).toHaveBeenCalledWith([
        { name: 'viewer', service: 'DOCUMENT', identifier: 'mine' },
      ])
    );
    await waitFor(() => expect(screen.queryByText('Oops')).toBeNull());
    expect(screen.getByText('Not mine')).toBeInTheDocument();
  });

  it('opens on the likes from a tile’s heart', async () => {
    likeState.count = 1;
    likeState.likers = [{ userName: 'cat', timestamp: NOW }];
    renderViewer({
      people: [{ name: 'ann', revs: [revs.a1.row] }],
      startIdentifier: 'a1',
      openSheet: { tab: 'likes' },
    });
    const sheet = await screen.findByTestId('rev-replies-sheet');
    expect(within(sheet).getByRole('tab', { name: /Likes/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(sheet).toHaveTextContent('cat');
  });

  it('tells the author who will show in an empty Likes tab', async () => {
    renderViewer({ people: [{ name: 'ann', revs: [revs.a1.row] }] }, 'ann');
    fireEvent.click(screen.getByRole('button', { name: 'Likes' }));
    const sheet = await screen.findByTestId('rev-replies-sheet');
    expect(sheet).toHaveTextContent(
      'When people like this Rev, they show here.'
    );
    expect(sheet).not.toHaveTextContent('Double-tap');
  });

  it('loads the replies after sending one when they had failed', async () => {
    vi.mocked(fetchRevReplies).mockRejectedValueOnce(new Error('Offline'));
    vi.mocked(publishRevReply).mockResolvedValue(
      reply('Me too', { name: 'viewer', identifier: 'mine' })
    );
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    expect(await screen.findByText("Replies didn't load")).toBeInTheDocument();

    vi.mocked(fetchRevReplies).mockResolvedValue([reply('First!')]);
    const box = screen.getByRole('textbox', { name: 'Reply' });
    fireEvent.change(box, { target: { value: 'Me too' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText('First!')).toBeInTheDocument();
    expect(screen.getByText('Me too')).toBeInTheDocument();
  });

  it('still says the others didn’t load when they fail again', async () => {
    vi.mocked(fetchRevReplies).mockRejectedValue(new Error('Offline'));
    vi.mocked(publishRevReply).mockResolvedValue(
      reply('Me too', { name: 'viewer', identifier: 'mine' })
    );
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    await screen.findByText("Replies didn't load");
    const box = screen.getByRole('textbox', { name: 'Reply' });
    fireEvent.change(box, { target: { value: 'Me too' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(
      await screen.findByText("Other replies didn't load")
    ).toBeInTheDocument();
    expect(screen.getByText('Me too')).toBeInTheDocument();
    vi.mocked(fetchRevReplies).mockResolvedValue([reply('First!')]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('First!')).toBeInTheDocument();
    expect(screen.queryByText("Other replies didn't load")).toBeNull();
  });

  it('puts the replies away with Escape before closing', async () => {
    const store = renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Reply to ann' }));
    const sheet = await screen.findByTestId('rev-replies-sheet');
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('rev-replies-sheet')).toBeNull()
    );
    expect(store.get(revViewerAtom)).not.toBeNull();
  });
});

describe('RevViewer off screen', () => {
  let view: ReturnType<typeof fakeIntersectionObserver>;

  beforeEach(() => {
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => revs[identifier] ?? null
    );
    vi.mocked(prepareRev).mockImplementation(async (row) =>
      revs[row.identifier] ? revs[row.identifier] : null
    );
    likeState.count = 0;
    likeState.hasLiked = false;
    likeState.likers = [];
    resetRevReplyCache();
    vi.mocked(fetchRevReplies).mockResolvedValue([]);
    view = fakeIntersectionObserver();
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'performance',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    view.restore();
    delete (document as { hidden?: boolean }).hidden;
  });

  function wait(ms: number) {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  /**
   * Hub puts another tab in front, hiding Torq's with display:none, or
   * brings it back. The page isn't told; only an IntersectionObserver is.
   */
  function hubShowsTorq(shown: boolean) {
    view.report(screen.getByTestId('rev-viewer'), shown);
  }

  /** ann's two Revs; the first is a photo that shows for a second. */
  function renderShortPhoto() {
    const short = readyRev('ann', 'a1');
    short.document.durationMs = 1000;
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? short : (revs[identifier] ?? null)
    );
    return renderViewer({
      people: [{ name: 'ann', revs: [revs.a1.row, revs.a2.row] }],
    });
  }

  function renderVideo() {
    vi.mocked(peekReadyRev).mockImplementation((identifier) =>
      identifier === 'a1' ? videoRev('a1') : (revs[identifier] ?? null)
    );
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    const stop = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {});
    renderViewer({
      people: [{ name: 'ann', revs: [revs.a1.row, revs.a2.row] }],
    });
    return { play, stop };
  }

  it('watches the dialog, which stays put, not the Rev that turns and slides', () => {
    renderViewer();
    expect(view.watched(screen.getByTestId('rev-viewer'))).toBe(true);
    expect(view.watched(screen.getByTestId('rev-viewer-stage'))).toBe(false);
  });

  it('holds a photo while Hub shows another tab, then plays on from where it was', () => {
    const store = renderShortPhoto();
    photoShows();
    hubShowsTorq(true);
    wait(400);
    const held = currentFill().style.transform;
    expect(held).toMatch(/^scaleX\(0\.[34]\d*\)$/);

    hubShowsTorq(false);
    wait(3000);
    expect(currentFill().style.transform).toBe(held);
    expect(store.get(revSeenAtom).a2).toBeUndefined();

    // Back: it carries on, without making up for the time away.
    hubShowsTorq(true);
    wait(300);
    expect(currentFill().style.transform).not.toBe(held);
    expect(store.get(revSeenAtom).a2).toBeUndefined();
    wait(400);
    expect(store.get(revSeenAtom).a2).toBeDefined();
  });

  it('pauses a video while Hub shows another tab, and plays it on when back', () => {
    const { play, stop } = renderVideo();
    const plays = play.mock.calls.length;
    expect(plays).toBeGreaterThan(0);
    // The first report says it is in view, as it was taken to be.
    hubShowsTorq(true);
    expect(stop).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledTimes(plays);

    hubShowsTorq(false);
    expect(stop).toHaveBeenCalled();
    expect(play).toHaveBeenCalledTimes(plays);

    hubShowsTorq(true);
    expect(play.mock.calls.length).toBeGreaterThan(plays);
  });

  it('keeps a video you paused paused when Hub brings Torq back', () => {
    const { play, stop } = renderVideo();
    fireEvent.keyDown(window, { key: ' ' });
    expect(stop).toHaveBeenCalled();
    hubShowsTorq(false);
    play.mockClear();
    hubShowsTorq(true);
    expect(play).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: ' ' });
    expect(play).toHaveBeenCalled();
  });

  it('pauses a video while the app is in the background', () => {
    const { play, stop } = renderVideo();
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => true,
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(stop).toHaveBeenCalled();
    play.mockClear();
    delete (document as { hidden?: boolean }).hidden;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(play).toHaveBeenCalled();
  });

  it('counts a Rev that arrives off screen as watched only once back', async () => {
    const slow = { name: 'ann', identifier: 'slow', created: NOW };
    let arrive: (rev: ReadyRev) => void = () => undefined;
    vi.mocked(prepareRev).mockImplementation((row) =>
      row.identifier === 'slow'
        ? new Promise<ReadyRev | null>((resolve) => (arrive = resolve))
        : Promise.resolve(revs[row.identifier] ?? null)
    );
    const store = renderViewer({ people: [{ name: 'ann', revs: [slow] }] });
    hubShowsTorq(false);
    await act(async () => arrive(readyRev('ann', 'slow')));
    expect(store.get(revSeenAtom).slow).toBeUndefined();
    hubShowsTorq(true);
    expect(store.get(revSeenAtom).slow).toBeTypeOf('number');
  });

  it('waits until back on screen to skip a Rev that will not load', async () => {
    const missing = { name: 'ann', identifier: 'missing', created: NOW };
    const store = renderViewer({
      people: [{ name: 'ann', revs: [missing, revs.a1.row] }],
    });
    hubShowsTorq(false);
    await act(async () => undefined);
    expect(
      screen.getByText("This Rev isn't available right now.")
    ).toBeInTheDocument();
    wait(10_000);
    // Still on it: the next Rev hasn't started unseen.
    expect(
      screen.getByText("This Rev isn't available right now.")
    ).toBeInTheDocument();
    expect(store.get(revSeenAtom).a1).toBeUndefined();
    hubShowsTorq(true);
    wait(3000);
    expect(store.get(revSeenAtom).a1).toBeDefined();
  });
});

describe('RevViewer hover lists, SuperLikes and the grid', () => {
  const realMatchMedia = window.matchMedia;

  /** A desktop with a mouse: hover lists show. */
  function withMouse(mouse: boolean) {
    window.matchMedia = ((query: string) => ({
      matches: mouse && query === '(hover: hover) and (pointer: fine)',
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  }

  function hover(kind: 'likes' | 'replies') {
    const spot = document.querySelector(`[data-peek="${kind}"]`);
    if (!spot) throw new Error(`No ${kind} button`);
    fireEvent.pointerEnter(spot, { pointerType: 'mouse' });
    return spot;
  }

  let path = '';
  function Path() {
    path = useLocation().pathname;
    return null;
  }

  beforeEach(() => {
    vi.mocked(peekReadyRev).mockImplementation(
      (identifier) => revs[identifier] ?? null
    );
    likeState.count = 0;
    likeState.hasLiked = false;
    likeState.loading = false;
    likeState.likers = [];
    resetRevReplyCache();
    vi.mocked(fetchRevReplies).mockResolvedValue([]);
    path = '';
    withMouse(true);
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('shows who liked beside the heart, and their profile from a name', async () => {
    likeState.count = 2;
    likeState.likers = [
      { userName: 'cat', timestamp: NOW },
      { userName: 'dan', timestamp: NOW },
    ];
    const store = renderViewer(request, 'viewer', <Path />);
    hover('likes');
    const panel = await screen.findByTestId('rev-peek-likes');
    expect(panel).toHaveTextContent('Liked by 2 people');
    expect(within(panel).getByRole('button', { name: 'dan' })).toBeVisible();

    fireEvent.click(within(panel).getByRole('button', { name: 'cat' }));
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(path).toBe('/user/cat');
  });

  it('lists SuperLikes in gold above the likes', async () => {
    likeState.count = 1;
    likeState.likers = [{ userName: 'cat', timestamp: NOW }];
    const store = renderViewer();
    act(() =>
      store.set(ownSuperLikesAtom, {
        a1: [
          {
            name: 'viewer',
            identifier: 'sl-1',
            postId: 'a1',
            author: 'ann',
            signature: 'sig-1',
            emoji: '🔥',
            created: NOW,
            amount: 5,
            message: 'So good',
          },
        ],
      })
    );
    hover('likes');
    const panel = await screen.findByTestId('rev-peek-likes');
    expect(panel).toHaveTextContent('SuperLikes · 5 QORT');
    expect(within(panel).getByTestId('rev-superlikers')).toHaveTextContent(
      'viewer🔥 5 QORTSo good'
    );
    expect(panel).toHaveTextContent('cat');
  });

  it('shows the replies beside their button, oldest first, and opens the sheet from one', async () => {
    vi.mocked(fetchRevReplies).mockResolvedValue([
      reply('First!', { createdAt: NOW - 50_000 }),
      reply('Later', { name: 'dan', createdAt: NOW - 10_000 }),
    ]);
    renderViewer();
    const spot = hover('replies');
    const panel = await screen.findByTestId('rev-peek-replies');
    expect(await within(panel).findByText('Later')).toBeInTheDocument();
    expect(panel).toHaveTextContent('2 replies');
    // A conversation: what came first reads first.
    expect(panel.textContent?.indexOf('First!')).toBeLessThan(
      panel.textContent?.indexOf('Later') ?? 0
    );

    // Moving from the button onto the list keeps it.
    fireEvent.pointerLeave(spot, { pointerType: 'mouse' });
    fireEvent.pointerEnter(panel, { pointerType: 'mouse' });
    await pause(250);
    expect(screen.getByTestId('rev-peek-replies')).toBeInTheDocument();

    fireEvent.click(within(panel).getByText('First!'));
    expect(await screen.findByTestId('rev-replies-sheet')).toBeInTheDocument();
    expect(screen.queryByTestId('rev-peek-replies')).toBeNull();
  });

  it('writes a reply in the list beside the button, to the Rev or to a reply, and stays while writing', async () => {
    vi.mocked(fetchRevReplies).mockResolvedValue([reply('First!')]);
    vi.mocked(publishRevReply).mockImplementation(async ({ rev, text }) => ({
      name: 'viewer',
      identifier: `sent-${text}`,
      revName: rev.name,
      revIdentifier: rev.identifier,
      text,
      createdAt: NOW,
    }));
    renderViewer();
    const spot = hover('replies');
    const panel = await screen.findByTestId('rev-peek-replies');
    await within(panel).findByText('First!');

    fireEvent.click(
      within(panel).getByRole('button', { name: 'Reply to cat' })
    );
    expect(within(panel).getByTestId('rev-peek-aiming')).toHaveTextContent(
      'Replying to cat'
    );
    const box = within(panel).getByRole('textbox', { name: 'Reply to cat' });
    act(() => box.focus());
    fireEvent.change(box, { target: { value: 'Agreed' } });
    // Writing: the mouse wandering off leaves the list where it is.
    fireEvent.pointerLeave(panel, { pointerType: 'mouse' });
    fireEvent.pointerLeave(spot, { pointerType: 'mouse' });
    await pause(400);
    expect(screen.getByTestId('rev-peek-replies')).toBeInTheDocument();

    fireEvent.keyDown(box, { key: 'Enter' });
    await within(panel).findByText('Agreed');
    expect(publishRevReply).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rev: { name: 'ann', identifier: 'a1' },
        text: 'Agreed',
        replyTo: { name: 'cat', identifier: 'reply-First!' },
      })
    );
    expect(within(panel).queryByTestId('rev-peek-aiming')).toBeNull();
  });

  it('puts the list away once the mouse leaves, or on Escape', async () => {
    renderViewer();
    const spot = hover('replies');
    const panel = await screen.findByTestId('rev-peek-replies');
    expect(panel).toHaveTextContent('No replies yet');
    expect(
      within(panel).getByRole('textbox', { name: 'Reply to ann' })
    ).toBeInTheDocument();
    fireEvent.pointerLeave(spot, { pointerType: 'mouse' });
    await waitFor(() =>
      expect(screen.queryByTestId('rev-peek-replies')).toBeNull()
    );

    hover('likes');
    const likes = await screen.findByTestId('rev-peek-likes');
    expect(likes).toHaveTextContent('No likes yet');
    fireEvent.keyDown(likes, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('rev-peek-likes')).toBeNull()
    );
    expect(screen.getByTestId('rev-viewer')).toBeInTheDocument();
  });

  it('shows no hover lists without a mouse', async () => {
    withMouse(false);
    renderViewer();
    hover('likes');
    await pause(300);
    expect(screen.queryByTestId('rev-peek-likes')).toBeNull();
  });

  it('keeps SuperLikes out of the ⋯ menu: they come under the heart', async () => {
    renderViewer();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    await screen.findByRole('menuitem', { name: 'Hide ann' });
    expect(screen.queryByRole('menuitem', { name: /SuperLike/ })).toBeNull();
  });

  it('offers a SuperLike beside the heart once you like the Rev', async () => {
    renderViewer();
    await pause(120);
    expect(screen.queryByRole('button', { name: 'SuperLike' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Like' }));
    await screen.findByRole('button', { name: 'Unlike' });
    // It springs in under the heart, before the replies.
    const superLike = await screen.findByRole('button', { name: 'SuperLike' });
    expect(superLike).toHaveAttribute('data-entering');
    const rail = screen.getByTestId('rev-viewer-actions');
    const buttons = within(rail).getAllByRole('button');
    expect(buttons.indexOf(superLike)).toBe(
      buttons.indexOf(screen.getByRole('button', { name: 'Unlike' })) + 1
    );
    await waitFor(() => expect(superLike).not.toHaveAttribute('data-entering'));
    fireEvent.click(superLike);
    expect(await screen.findByText('To ann')).toBeInTheDocument();
    expect(screen.getByText('Their Rev')).toBeInTheDocument();
    expect(
      screen.getByText(/Shown with your SuperLike on the Rev/)
    ).toBeInTheDocument();
  });

  it('shows the SuperLike at once, without springing, on a Rev liked before', async () => {
    likeState.hasLiked = true;
    renderViewer();
    const superLike = await screen.findByRole('button', { name: 'SuperLike' });
    await pause(50);
    expect(superLike).not.toHaveAttribute('data-entering');
  });

  it('keeps a gold SuperLike again once you have SuperLiked the Rev', async () => {
    const store = renderViewer();
    await pause(120);
    act(() =>
      store.set(ownSuperLikesAtom, {
        a1: [
          {
            name: 'viewer',
            identifier: 'sl-1',
            postId: 'a1',
            author: 'ann',
            signature: 'sig-1',
            emoji: '🔥',
            created: NOW,
            amount: 5,
            message: '',
          },
        ],
      })
    );
    const again = await screen.findByRole('button', {
      name: 'SuperLike again',
    });
    expect(again).toHaveAttribute('data-super', 'sent');
  });

  it('offers no SuperLike beside the heart on your own Rev', async () => {
    likeState.hasLiked = true;
    likeState.count = 2;
    renderViewer(request, 'ann');
    await screen.findByRole('button', { name: 'Likes (2)' });
    expect(screen.queryByRole('button', { name: 'SuperLike' })).toBeNull();
  });

  it('dates a Rev opened from a link once it has loaded', async () => {
    renderViewer({
      people: [{ name: 'ann', revs: [{ ...revs.a1.row, created: 0 }] }],
      startIdentifier: 'a1',
      fromLink: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    const grid = await screen.findByTestId('rev-overview');
    // Minutes since the file loaded, however long the run has taken.
    expect(grid).toHaveTextContent(/ann1· \d+m ago/);
  });

  it('dates each Rev on the grid and opens a profile from a name', async () => {
    const store = renderViewer(request, 'viewer', <Path />);
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    const grid = await screen.findByTestId('rev-overview');
    expect(grid).toHaveTextContent(/ann2· newest \d+m ago/);
    const tile = within(grid).getByRole('button', { name: 'ann, Rev 1 of 2' });
    expect(tile).toHaveTextContent(/^\d+mPlaying$/);
    expect(tile).toHaveAttribute('title');

    fireEvent.click(within(grid).getByRole('button', { name: 'bob' }));
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(path).toBe('/user/bob');
  });

  const liked = (names: string[]) =>
    names.map((name, index) => ({ name, at: NOW - index * 1000 }));

  function openGrid() {
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    return screen.findByTestId('rev-overview');
  }

  /** Unfolds a row's replies under it, from the count after its last Rev. */
  async function unfold(panel: HTMLElement) {
    const toggle = within(panel).getByRole('button', { name: /repl(y|ies)$/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const thread = panel.nextElementSibling as HTMLElement;
    expect(thread).toHaveAttribute('data-testid', 'rev-row-thread');
    return thread;
  }

  it('puts each row’s likes and replies right after its last Rev, folded, and counts each Rev', async () => {
    vi.mocked(loadRevCounts).mockResolvedValueOnce({
      a1: { likes: 3, replies: 1, likers: liked(['cat', 'dan', 'eve']) },
      a2: { likes: 1, replies: 0, likers: liked(['cat']) },
      b1: { likes: 0, replies: 0, likers: [] },
    });
    vi.mocked(fetchRevReplies).mockImplementation(async (_l, _o, rev) =>
      rev.identifier === 'a1' ? [reply('Lovely!')] : []
    );
    renderViewer();
    const grid = await openGrid();

    // Asked once, for every Rev on the grid.
    expect(loadRevCounts).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(loadRevCounts).mock.calls[0][0].map((rev) => rev.identifier)
    ).toEqual(['a1', 'a2', 'b1']);

    const panels = within(grid).getAllByTestId('rev-row-panel');
    expect(panels).toHaveLength(2);
    // The panel follows the row's last Rev.
    expect(panels[0].previousElementSibling).toHaveAccessibleName(
      /^ann, Rev 2 of 2/
    );
    await waitFor(() =>
      expect(
        within(panels[0]).getByRole('button', { name: /^4 likes/ })
      ).toBeEnabled()
    );
    const annReplies = within(panels[0]).getByRole('button', {
      name: '1 reply',
    });
    expect(annReplies).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(panels[1]).getByRole('button', { name: '0 replies' })
    ).toHaveAttribute('aria-expanded', 'false');

    // Folded: nothing is read until a row is opened.
    expect(within(grid).queryByTestId('rev-row-thread')).toBeNull();
    expect(fetchRevReplies).not.toHaveBeenCalled();

    // Opened, a row's replies go under the whole row, before the next one.
    const thread = await unfold(panels[1]);
    expect(
      await within(thread).findByText(
        'No replies yet. Be the first to reply to bob.'
      )
    ).toBeVisible();
    expect(fetchRevReplies).toHaveBeenCalledTimes(1);
    fireEvent.click(
      within(panels[1]).getByRole('button', { name: '0 replies' })
    );
    expect(within(grid).queryByTestId('rev-row-thread')).toBeNull();

    const first = within(grid).getByRole('button', {
      name: 'ann, Rev 1 of 2, 3 likes, 1 reply',
    });
    expect(first).toHaveTextContent(/^\d+m31Playing$/);
    expect(first.getAttribute('title')).toMatch(/ · 3 likes · 1 reply$/);
    // No hearts on a Rev no one has liked yet.
    expect(
      within(grid).getByRole('button', {
        name: 'bob, Rev 1 of 1, 0 likes, 0 replies',
      })
    ).toHaveTextContent(/^\d+m$/);
  });

  it('unfolds the replies by Rev, each Rev’s beside a picture of it, and opens a profile or plays the Rev from them', async () => {
    vi.mocked(fetchRevReplies).mockImplementation(async (_l, _o, rev) =>
      rev.identifier === 'a1'
        ? [
            reply('First!', { createdAt: NOW - 50_000 }),
            reply('Lovely, @bob', { name: 'dan', createdAt: NOW - 10_000 }),
          ]
        : rev.identifier === 'a2'
          ? [
              reply('Second one', {
                name: 'eve',
                revIdentifier: 'a2',
                createdAt: NOW - 5_000,
              }),
            ]
          : [reply('Hi bob', { revName: 'bob', revIdentifier: 'b1' })]
    );
    const store = renderViewer(request, 'viewer', <Path />);
    const grid = await openGrid();
    const [annPanel, bobPanel] = within(grid).getAllByTestId('rev-row-panel');
    const thread = await unfold(annPanel);

    // In the row's order, each Rev's replies oldest first.
    const groups = await within(thread).findAllByTestId('rev-row-group');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveTextContent(/^On the \d+m Rev · 2 replies/);
    expect(
      within(groups[0])
        .getAllByTestId('rev-row-reply')
        .map((item) => item.textContent)
    ).toEqual([
      // "now" for under a minute, then minutes.
      expect.stringMatching(/^cat(now|\d+m)ReplyFirst!$/),
      expect.stringMatching(/^dan(now|\d+m)ReplyLovely, bob$/),
    ]);
    expect(groups[1]).toHaveTextContent(/^On the \d+m Rev · 1 reply/);
    expect(groups[1]).toHaveTextContent('Second one');

    // The mouse on a Rev's replies marks that Rev in the row above.
    const second = within(grid).getByRole('button', { name: /^ann, Rev 2 / });
    expect(second).not.toHaveAttribute('data-linked');
    fireEvent.pointerEnter(groups[1]);
    expect(second).toHaveAttribute('data-linked', 'true');
    fireEvent.pointerLeave(groups[1]);
    expect(second).not.toHaveAttribute('data-linked');

    // One Rev in a row: its replies need no picture of it.
    const bobThread = await unfold(bobPanel);
    await within(bobThread).findByText('Hi bob');
    expect(within(bobThread).queryByTestId('rev-row-group')).toBeNull();

    // The picture plays the Rev.
    fireEvent.click(
      within(groups[1]).getByRole('button', { name: /^Play the \d+m Rev$/ })
    );
    await waitFor(() =>
      expect(screen.queryByTestId('rev-overview')).toBeNull()
    );
    expect(store.get(revViewerAtom)).not.toBeNull();

    // Opened again, the grid starts folded.
    const again = await openGrid();
    expect(within(again).queryByTestId('rev-row-thread')).toBeNull();
    const againThread = await unfold(
      within(again).getAllByTestId('rev-row-panel')[0]
    );
    fireEvent.click(
      await within(againThread).findByRole('link', { name: '@bob' })
    );
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(path).toBe('/user/bob');
  });

  it('sends a reply to the row’s newest Rev, or to the reply answered on its Rev', async () => {
    vi.mocked(fetchRevReplies).mockImplementation(async (_l, _o, rev) =>
      rev.identifier === 'a1' ? [reply('First!')] : []
    );
    vi.mocked(publishRevReply).mockImplementation(async ({ rev, text }) => ({
      name: 'viewer',
      identifier: `sent-${text}`,
      revName: rev.name,
      revIdentifier: rev.identifier,
      text,
      createdAt: NOW,
    }));
    renderViewer();
    const grid = await openGrid();
    const thread = await unfold(
      within(grid).getAllByTestId('rev-row-panel')[0]
    );
    await within(thread).findByText('First!');

    const box = within(thread).getByRole('textbox', {
      name: /^Reply to ann's \d+m Rev$/,
    });
    // Writing marks the Rev the reply goes to.
    act(() => box.focus());
    expect(
      within(grid).getByRole('button', { name: /^ann, Rev 2 / })
    ).toHaveAttribute('data-linked', 'true');
    fireEvent.change(box, { target: { value: 'So good' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await within(thread).findByText('So good');
    expect(publishRevReply).toHaveBeenLastCalledWith(
      expect.objectContaining({
        userName: 'viewer',
        rev: { name: 'ann', identifier: 'a2' },
        text: 'So good',
      })
    );
    expect(box).toHaveValue('');
    // It joins that Rev's replies.
    const groups = within(thread).getAllByTestId('rev-row-group');
    expect(groups[1]).toHaveTextContent('So good');

    // Answering cat's reply goes to the Rev cat replied to, naming the
    // reply it answers instead of putting @cat in the words.
    const first = within(thread)
      .getAllByTestId('rev-row-reply')
      .find((item) => item.textContent?.endsWith('First!'));
    fireEvent.click(
      within(first!).getByRole('button', { name: 'Reply to cat' })
    );
    expect(box).toHaveValue('');
    expect(within(thread).getByTestId('rev-row-aiming')).toHaveTextContent(
      'Replying to cat'
    );
    expect(first).toHaveAttribute('data-target', 'true');
    fireEvent.change(box, { target: { value: 'agreed' } });
    fireEvent.click(within(thread).getByRole('button', { name: 'Send reply' }));
    await within(thread).findByText('agreed', { exact: false });
    expect(publishRevReply).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rev: { name: 'ann', identifier: 'a1' },
        replyTo: { name: 'cat', identifier: 'reply-First!' },
      })
    );
    expect(within(thread).queryByTestId('rev-row-aiming')).toBeNull();

    // A Rev's own Reply aims the box at it.
    fireEvent.click(
      within(groups[1]).getByRole('button', { name: /^Reply on the \d+m Rev$/ })
    );
    fireEvent.change(box, { target: { value: 'Again' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await within(thread).findByText('Again');
    expect(publishRevReply).toHaveBeenLastCalledWith(
      expect.objectContaining({ rev: { name: 'ann', identifier: 'a2' } })
    );
  });

  it('offers Like and Reply on a Rev from a right click or a held finger', async () => {
    vi.mocked(loadRevCounts).mockResolvedValueOnce({
      a1: { likes: 0, replies: 0, likers: [] },
      a2: { likes: 1, replies: 0, likers: [{ name: 'cat', at: NOW }] },
      b1: { likes: 0, replies: 0, likers: [] },
    });
    vi.mocked(likePost).mockClear();
    renderViewer();
    const grid = await openGrid();
    const tile = () =>
      within(grid).getByRole('button', { name: /^ann, Rev 2 / });
    await waitFor(() => expect(tile()).toHaveAccessibleName(/1 like,/));

    // A right click: Like asks Qortal at once and counts straight away.
    fireEvent.contextMenu(tile(), { clientX: 40, clientY: 60 });
    let menu = await screen.findByRole('menu');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Like' }));
    expect(likePost).toHaveBeenCalledWith(
      'a2',
      expect.anything(),
      'viewer',
      undefined
    );
    await waitFor(() => expect(tile()).toHaveAccessibleName(/2 likes,/));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    // Liked now: the menu offers to take it back. Escape closes only it.
    fireEvent.contextMenu(tile(), { clientX: 40, clientY: 60 });
    menu = await screen.findByRole('menu');
    expect(
      within(menu).getByRole('menuitem', { name: 'Unlike' })
    ).toBeInTheDocument();
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.getByTestId('rev-overview')).toBeInTheDocument();

    // A held finger opens it too, and lifting it doesn't play the Rev.
    const held = tile();
    fireEvent.pointerDown(held, {
      pointerType: 'touch',
      clientX: 20,
      clientY: 20,
    });
    menu = await screen.findByRole('menu', {}, { timeout: 1500 });
    fireEvent.pointerUp(held, { pointerType: 'touch' });
    fireEvent.click(held);
    expect(screen.getByTestId('rev-overview')).toBeInTheDocument();

    // Reply unfolds the row's replies, aimed at that Rev, ready to write.
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reply' }));
    const thread = await within(grid).findByTestId('rev-row-thread');
    const box = within(thread).getByRole('textbox', {
      name: /^Reply to ann's \d+m Rev$/,
    });
    await waitFor(() => expect(box).toHaveFocus());
    expect(tile()).toHaveAttribute('data-linked', 'true');
  });

  it('offers only Reply on your own Rev', async () => {
    renderViewer(request, 'ann');
    const grid = await openGrid();
    fireEvent.contextMenu(
      within(grid).getByRole('button', { name: /^ann, Rev 1 / }),
      { clientX: 40, clientY: 60 }
    );
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual(['Reply']);
  });

  it('lists who liked or reacted when the mouse rests on the likes', async () => {
    vi.mocked(loadRevCounts).mockResolvedValueOnce({
      a1: { likes: 2, replies: 2, likers: liked(['cat', 'dan']) },
      a2: { likes: 0, replies: 0, likers: [] },
      b1: { likes: 0, replies: 0, likers: [] },
    });
    vi.mocked(fetchRevReplies).mockImplementation(async (_l, _o, rev) =>
      rev.identifier === 'a1'
        ? [
            reply('😍', { name: 'dan', identifier: 'r-dan' }),
            reply('🔥', { name: 'eve', identifier: 'r-eve' }),
          ]
        : []
    );
    const store = renderViewer(request, 'viewer', <Path />);
    const grid = await openGrid();
    const panel = within(grid).getAllByTestId('rev-row-panel')[0];
    const likes = await within(panel).findByRole('button', {
      name: '2 likes. Who reacted',
    });
    await waitFor(() => expect(likes).toBeEnabled());
    expect(fetchRevReplies).not.toHaveBeenCalled();

    // The quick reactions are among the replies, fetched now.
    fireEvent.pointerEnter(likes, { pointerType: 'mouse' });
    const card = await screen.findByTestId('rev-row-reactions');
    await waitFor(() => expect(card).toHaveTextContent('3 people reacted'));
    expect(
      within(card)
        .getAllByRole('button')
        .map((button) => button.textContent)
    ).toEqual(['cat', 'dan', 'eve']);
    expect(within(card).getByLabelText('liked 😍')).toBeVisible();
    expect(within(card).getByLabelText('🔥')).toBeVisible();
    // The replies stay folded.
    expect(within(grid).queryByTestId('rev-row-thread')).toBeNull();

    fireEvent.pointerLeave(likes, { pointerType: 'mouse' });
    await waitFor(() =>
      expect(screen.queryByTestId('rev-row-reactions')).toBeNull()
    );

    // A tap opens it too; a name opens that profile.
    fireEvent.click(likes);
    fireEvent.click(
      within(await screen.findByTestId('rev-row-reactions')).getByRole(
        'button',
        { name: 'eve' }
      )
    );
    await waitFor(() => expect(store.get(revViewerAtom)).toBeNull());
    expect(path).toBe('/user/eve');
  });

  it('still shows the replies when the likes could not be counted', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(loadRevCounts).mockRejectedValueOnce(new Error('Offline'));
    vi.mocked(fetchRevReplies).mockImplementation(async (_l, _o, rev) =>
      rev.identifier === 'a1' ? [reply('First!')] : []
    );
    renderViewer();
    const grid = await openGrid();
    await waitFor(() => expect(error).toHaveBeenCalled());
    const panel = within(grid).getAllByTestId('rev-row-panel')[0];
    expect(within(panel).queryByRole('button', { name: /likes/ })).toBeNull();
    const thread = await unfold(panel);
    await within(thread).findByText('First!');
    expect(
      within(grid).getByRole('button', { name: 'ann, Rev 1 of 2' })
    ).toBeVisible();
    error.mockRestore();
  });
});
