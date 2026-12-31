import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import type { ReactElement } from 'react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);
vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  fetchRevDocument: vi.fn(),
}));

import { showSuccess } from 'qapp-core';
import {
  RevPostBlock,
  RevPostRibbon,
} from '../../components/revs/RevPostBlock';
import {
  REV_SHARE_OFFER_DELAY_MS,
  RevShareOffer,
} from '../../components/revs/RevShareOffer';
import { resetRevArchives } from '../../hooks/useUserRevArchive';
import { composeSeedAtom } from '../../state/global/composeSeed';
import { revViewerAtom } from '../../state/global/revs';
import { revShareOfferAtom } from '../../state/global/revShareOffer';
import { revPostOfferAtom, revsHiddenAtom } from '../../state/global/settings';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import type { RevDocument } from '../../utils/revLayers';
import { fetchRevDocument } from '../../utils/revQdn';
import type { RevPostItem } from '../../utils/revPost';

const DAY = 24 * 60 * 60 * 1000;
const SHARED = new Date(2026, 11, 6, 12, 0).getTime();

function item(index: number, extra: Partial<RevPostItem> = {}): RevPostItem {
  return {
    name: 'ann',
    identifier: `rev_${index}`,
    createdAt: SHARED - 60_000,
    type: index % 2 ? 'video' : 'image',
    batchId: 'set1',
    batchIndex: index,
    ...extra,
  };
}

function revDocument(identifier: string): RevDocument {
  return {
    version: 1,
    name: 'ann',
    createdAt: SHARED - 60_000,
    media: {
      type: 'video',
      service: 'VIDEO',
      identifier: `${identifier}_m`,
      mimeType: 'video/mp4',
      width: 1080,
      height: 1920,
      durationMs: 9_000,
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
    durationMs: 9_000,
    layers: [
      {
        id: 't1',
        type: 'text',
        z: 1,
        x: 540,
        y: 400,
        scale: 1,
        rotation: 0,
        text: 'Hills',
        style: 'strong',
        color: '#ffffff',
        background: 'none',
        align: 'center',
        size: 72,
      },
    ],
    mentions: [],
  } as RevDocument;
}

function renderWith(
  ui: ReactElement,
  initial: Parameters<typeof createTestStore>[0] = []
) {
  const store = createTestStore(initial);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>
    </Wrapper>
  );
  return store;
}

describe('RevPostBlock', () => {
  beforeEach(() => {
    resetRevArchives();
    vi.mocked(fetchRevDocument).mockReset();
    vi.mocked(fetchRevDocument).mockImplementation(async (_name, id) =>
      revDocument(id)
    );
  });

  it('shows one Rev large, with its captions, and plays it', async () => {
    const store = renderWith(<RevPostBlock items={[item(1)]} />);
    const block = screen.getByTestId('rev-post-block');
    expect(
      await within(block).findByTestId('rev-post-layers')
    ).toBeInTheDocument();
    expect(within(block).getByTestId('rev-post-length')).toHaveTextContent(
      '0:09'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Watch video Rev' }));
    expect(store.get(revViewerAtom)).toMatchObject({
      people: [
        {
          name: 'ann',
          revs: [{ name: 'ann', identifier: 'rev_1', type: 'video' }],
        },
      ],
      startIdentifier: 'rev_1',
    });
  });

  it('shows a set as a wall, playing in order from the one tapped', async () => {
    const items = [item(0), item(1), item(2)];
    const store = renderWith(<RevPostBlock items={items} />);
    expect(screen.getAllByTestId('rev-post-tile')).toHaveLength(3);
    expect(screen.getByText('Play all 3')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Watch video Rev 2 of 3' })
    );
    const request = store.get(revViewerAtom);
    expect(request?.startIdentifier).toBe('rev_1');
    expect(request?.people[0].revs.map((row) => row.identifier)).toEqual([
      'rev_0',
      'rev_1',
      'rev_2',
    ]);
  });

  it('puts a play badge on a video Rev only, not on a photo', async () => {
    vi.mocked(fetchRevDocument).mockImplementation(async (_name, id) => {
      const doc = revDocument(id);
      return id === 'rev_0'
        ? ({
            ...doc,
            media: {
              type: 'image',
              service: 'IMAGE',
              identifier: `${id}_m`,
              mimeType: 'image/jpeg',
              width: 1080,
              height: 1920,
            },
          } as RevDocument)
        : doc;
    });
    renderWith(<RevPostBlock items={[item(0)]} />);
    const block = screen.getByTestId('rev-post-block');
    await within(block).findByTestId('rev-post-layers');
    expect(block.querySelector('[data-rev-share-play]')).toBeNull();
    cleanup();

    renderWith(<RevPostBlock items={[item(1)]} />);
    const video = screen.getByTestId('rev-post-block');
    await within(video).findByTestId('rev-post-layers');
    expect(video.querySelector('[data-rev-share-play]')).not.toBeNull();
  });

  it('opens photos full screen and plays only sets with a video', () => {
    renderWith(<RevPostBlock items={[item(0)]} />);
    expect(screen.getByText('Full screen')).toBeInTheDocument();
    expect(screen.queryByText('Watch')).toBeNull();
    cleanup();

    renderWith(<RevPostBlock items={[item(0), item(2)]} />);
    expect(screen.getByText('View all 2')).toBeInTheDocument();
    cleanup();

    renderWith(<RevPostBlock items={[item(1)]} />);
    expect(screen.getByText('Watch')).toBeInTheDocument();
  });

  it('still shows and plays with Revs hidden in Settings', async () => {
    const store = renderWith(<RevPostBlock items={[item(0)]} />, [
      [revsHiddenAtom, true],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Watch Rev' }));
    expect(store.get(revViewerAtom)?.startIdentifier).toBe('rev_0');
  });

  it('says when a Rev isn’t there any more, and offers nothing to watch', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(null);
    const store = renderWith(<RevPostBlock items={[item(0)]} />);
    expect(
      await screen.findByText("This Rev isn't available")
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Watch')).toBeNull());
    const tile = screen.getByRole('button', {
      name: "This Rev isn't available",
    });
    expect(tile).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(tile);
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it('plays the rest of a set when one of it has gone', async () => {
    vi.mocked(fetchRevDocument).mockImplementation(async (_name, id) =>
      id === 'rev_1' ? null : revDocument(id)
    );
    const store = renderWith(
      <RevPostBlock items={[item(0), item(1), item(2)]} />
    );
    // The video has gone: two photos are left, to open full screen.
    expect(await screen.findByText('View all 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Watch Rev 3 of 3' }));
    expect(
      store.get(revViewerAtom)?.people[0].revs.map((row) => row.identifier)
    ).toEqual(['rev_0', 'rev_2']);
  });

  it('ticks a set’s Revs on and off in the composer, and plays none', () => {
    const onToggle = vi.fn();
    const onRemove = vi.fn();
    const store = renderWith(
      <RevPostBlock
        items={[item(0), item(1)]}
        select={{ chosen: new Set(['rev_0']), onToggle }}
        onRemove={onRemove}
      />
    );
    const off = screen.getByRole('button', { name: 'Put back Rev 2' });
    expect(off).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(off);
    expect(onToggle).toHaveBeenCalledWith('rev_1');
    fireEvent.click(screen.getByRole('button', { name: 'Leave out Rev 1' }));
    expect(onToggle).toHaveBeenCalledWith('rev_0');
    expect(store.get(revViewerAtom)).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Take the Revs off this post' })
    );
    expect(onRemove).toHaveBeenCalled();
  });
});

describe('RevPostRibbon', () => {
  it('names the day it was shared, and an older Rev’s own day', () => {
    renderWith(
      <RevPostRibbon
        items={[item(0, { createdAt: SHARED - 2 * DAY }), item(1)]}
        sharedAt={SHARED}
      />
    );
    const ribbon = screen.getByTestId('rev-post-ribbon');
    expect(ribbon).toHaveTextContent('Rev');
    expect(ribbon).toHaveTextContent(/2 Revs shared on .*2026/);
    expect(ribbon).toHaveTextContent(/made /);
  });

  it('opens All Revs from its Rev mark on a post, not in the composer', () => {
    const store = renderWith(
      <RevPostRibbon items={[item(0), item(1)]} sharedAt={SHARED} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    expect(store.get(revViewerAtom)).toMatchObject({
      people: [{ name: 'ann' }],
      startIdentifier: 'rev_0',
      openGrid: true,
    });
    cleanup();

    renderWith(
      <RevPostRibbon items={[item(0)]} sharedAt={SHARED} place="composer" />
    );
    expect(screen.queryByRole('button', { name: 'All Revs' })).toBeNull();
  });
});

describe('RevShareOffer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(showSuccess).mockClear();
    globalThis.URL.revokeObjectURL = vi.fn();
  });

  function renderOffer() {
    const store = renderWith(<RevShareOffer />, [
      [
        revShareOfferAtom,
        { items: [item(0), item(1)], posters: ['blob:a', 'blob:b'] },
      ],
    ]);
    act(() => {
      vi.advanceTimersByTime(REV_SHARE_OFFER_DELAY_MS);
    });
    vi.useRealTimers();
    return store;
  }

  it('offers the set to the feed once the editor has gone', () => {
    const store = renderOffer();
    const offer = screen.getByTestId('rev-share-offer');
    expect(offer).toHaveTextContent('Your 2 Revs are posted');
    expect(within(offer).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Share to feed' }));
    expect(store.get(composeSeedAtom)).toEqual({
      revs: [item(0), item(1)],
    });
  });

  it('can stop offering, until Settings turns it back on', () => {
    const store = renderOffer();
    fireEvent.click(screen.getByRole('button', { name: "Don't offer again" }));
    expect(store.get(revPostOfferAtom)).toBe(false);
    expect(store.get(composeSeedAtom)).toBeNull();
    expect(showSuccess).toHaveBeenCalled();
  });
});
