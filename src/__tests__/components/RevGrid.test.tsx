import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

const counts = vi.hoisted(() => ({
  likers: [] as { userName: string; timestamp: number }[],
  hasLiked: false,
  replies: 0,
  waiting: [] as unknown[],
  document: null as {
    likeEmoji?: string;
    layers: unknown[];
    drawing?: { identifier: string };
  } | null,
}));

vi.mock('../../hooks/useLikes', () => ({
  useLikes: () => ({
    count: counts.likers.length,
    likers: counts.likers,
    isLoading: false,
  }),
}));
vi.mock('../../hooks/useHasLiked', () => ({
  useHasLiked: () => ({ hasLiked: counts.hasLiked, isLoading: false }),
}));
vi.mock('../../hooks/useRevReplies', () => ({
  useRevReplies: () => ({ count: counts.replies }),
  useWaitingRevReplies: () => counts.waiting,
}));
vi.mock('../../hooks/useUserRevArchive', () => ({
  useArchivedRevDocument: () => counts.document,
}));
vi.mock('../../utils/revReadiness', () => ({
  prepareRev: vi.fn(async () => null),
}));
vi.mock('../../utils/postQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/postQdn')>()),
  likePost: vi.fn(async () => 'like-id'),
  unlikePost: vi.fn(async () => undefined),
}));

import { useGlobal } from 'qapp-core';
import { RevGrid } from '../../components/revs/RevGrid';
import { likePost } from '../../utils/postQdn';
import { prepareRev } from '../../utils/revReadiness';
import { likeBurstAtom } from '../../state/global/likes';
import {
  revPendingAtom,
  revPendingOwnerAtom,
  revPendingStoreAtom,
} from '../../state/global/revPending';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const row = { name: 'ann', identifier: 'rev-1', created: 1_700_000_000_000 };

function renderGrid(own = false, warm = false) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'viewer' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const onOpen = vi.fn();
  const onOpenSheet = vi.fn();
  const store = createTestStore([
    [revPendingStoreAtom, {}],
    [revPendingOwnerAtom, 'viewer'],
  ]);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <RevGrid
          rows={[row]}
          onOpen={onOpen}
          own={own}
          onOpenSheet={onOpenSheet}
          warm={warm}
        />
      </ThemeProvider>
    </Wrapper>
  );
  const stats = within(screen.getByTestId('rev-tile-stats'));
  return { onOpen, onOpenSheet, stats, store };
}

describe('RevGrid tile counts', () => {
  beforeEach(() => {
    counts.likers = [
      { userName: 'bob', timestamp: 3 },
      { userName: 'cat', timestamp: 2 },
      { userName: 'dan', timestamp: 1 },
    ];
    counts.hasLiked = false;
    counts.replies = 2;
    counts.waiting = [];
    counts.document = null;
    vi.mocked(likePost).mockClear();
    vi.mocked(prepareRev).mockClear();
  });

  it('fetches the rest of a Rev behind the scenes once its text is in, on a row that asks', () => {
    renderGrid(false, true);
    expect(prepareRev).not.toHaveBeenCalled();
    cleanup();

    counts.document = { layers: [] };
    renderGrid(false, true);
    expect(prepareRev).toHaveBeenCalledWith(row, {
      document: counts.document,
    });
  });

  it('leaves the rest of a Rev until it is opened on other rows', () => {
    counts.document = { layers: [] };
    renderGrid();
    expect(prepareRev).not.toHaveBeenCalled();
  });

  it('shows likes and replies, with who liked on hover', async () => {
    const { stats } = renderGrid();
    const heart = stats.getByRole('button', { name: 'Like (3)' });
    expect(heart).toHaveTextContent('3');
    expect(
      stats.getByRole('button', { name: 'Replies (2)' })
    ).toHaveTextContent('2');
    fireEvent.mouseOver(heart);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Liked by bob, cat and 1 other'
    );
  });

  it('likes from the tile right away, without opening it', async () => {
    const { stats, onOpen, store } = renderGrid();
    fireEvent.click(stats.getByRole('button', { name: 'Like (3)' }));
    await waitFor(() => expect(likePost).toHaveBeenCalledTimes(1));
    expect(vi.mocked(likePost).mock.calls[0].slice(0, 3)).toEqual([
      'rev-1',
      expect.anything(),
      'viewer',
    ]);
    // Asked for now, so nothing waits for later; the heart pops once saved.
    expect(store.get(revPendingAtom).likes).toEqual({});
    await waitFor(() => expect(store.get(likeBurstAtom)['rev-1']).toBe(1));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows the emoji the Rev picked for its likes', () => {
    counts.document = { likeEmoji: '😂', layers: [] };
    const { stats } = renderGrid();
    expect(
      within(stats.getByRole('button', { name: 'Like (3)' })).getByTestId(
        'like-emoji'
      )
    ).toHaveTextContent('😂');
  });

  it('counts your reactions still waiting for approval', () => {
    counts.waiting = [{ identifier: 'waiting-1' }];
    const { stats } = renderGrid();
    expect(
      stats.getByRole('button', { name: 'Replies (3)' })
    ).toHaveTextContent('3');
  });

  it('opens the replies to read or add one', () => {
    const { stats, onOpenSheet, onOpen } = renderGrid();
    fireEvent.click(stats.getByRole('button', { name: 'Replies (2)' }));
    expect(onOpenSheet).toHaveBeenCalledWith(
      row,
      expect.any(HTMLElement),
      'replies'
    );
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows who liked your own Rev instead of liking it', () => {
    const { stats, onOpenSheet, store } = renderGrid(true);
    fireEvent.click(stats.getByRole('button', { name: 'Likes (3)' }));
    expect(store.get(revPendingAtom).likes).toEqual({});
    expect(onOpenSheet).toHaveBeenCalledWith(
      row,
      expect.any(HTMLElement),
      'likes'
    );
  });

  it('still opens the Rev from the rest of the tile', () => {
    const { onOpen } = renderGrid();
    fireEvent.click(screen.getByTestId('rev-tile'));
    expect(onOpen).toHaveBeenCalledWith(row, expect.any(HTMLElement));
  });

  it('draws no photo layers on a tile: the poster has them', () => {
    const photoLayer = {
      id: 'p',
      type: 'image',
      identifier: 'rev-1_i0',
      width: 1080,
      height: 720,
      z: 1,
      x: 540,
      y: 960,
      scale: 0.6,
      rotation: 0,
    };
    counts.document = { layers: [photoLayer] };
    renderGrid();
    // Nothing else to draw, so no layers at all.
    expect(screen.queryByTestId('rev-tile-layers')).toBeNull();
    cleanup();

    counts.document = {
      layers: [
        photoLayer,
        {
          id: 'e',
          type: 'emoji',
          emoji: '🔥',
          z: 2,
          x: 540,
          y: 400,
          scale: 1,
          rotation: 0,
        },
      ],
    };
    renderGrid();
    const layers = screen.getByTestId('rev-tile-layers');
    expect(layers).toHaveTextContent('🔥');
    expect(layers.querySelector('[data-rev-photo]')).toBeNull();
  });

  it('draws a photo again over what the tile draws live under it', () => {
    const photo = (id: string, z: number, behind?: boolean) => ({
      id,
      type: 'image',
      identifier: `rev-1_i${id}`,
      width: 1080,
      height: 720,
      z,
      x: 540,
      y: 960,
      scale: 0.6,
      rotation: 0,
      ...(behind && { behind: true }),
    });
    const emoji = {
      id: 'e',
      type: 'emoji',
      emoji: '🔥',
      z: 1,
      x: 540,
      y: 400,
      scale: 1,
      rotation: 0,
    };
    // Sent to the front over a sticker: it stays over it, in its order.
    counts.document = { layers: [photo('0', 0), emoji, photo('1', 2)] };
    renderGrid();
    let layers = screen.getByTestId('rev-tile-layers');
    let drawn = [...layers.querySelectorAll('[data-rev-layer]')].map((node) =>
      node.getAttribute('data-rev-layer')
    );
    // The photo under the sticker is in the poster already.
    expect(drawn).toEqual(['e', '1']);
    expect(
      layers.querySelector('[data-rev-photo] img')?.getAttribute('src')
    ).toContain('rev-1_i1');
    cleanup();

    // Over the drawing, any photo on top is drawn again; one behind the
    // main photo is not.
    counts.document = {
      layers: [photo('0', 0, true), photo('1', 1)],
      drawing: { identifier: 'rev-1_d' },
    };
    renderGrid();
    layers = screen.getByTestId('rev-tile-layers');
    drawn = [...layers.querySelectorAll('[data-rev-layer]')].map((node) =>
      node.getAttribute('data-rev-layer')
    );
    expect(drawn).toEqual(['1']);
  });
});
