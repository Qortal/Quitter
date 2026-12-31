import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { getDefaultStore } from 'jotai';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

// These walk through whole editing sessions: about 1.5 s alone, but several
// times that when the full suite shares the machine.
vi.setConfig({ testTimeout: 15_000 });

vi.mock('../../utils/revMedia', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/revMedia')>();
  return {
    ...actual,
    // jsdom has no canvas: the photo with its covers drawn in is a stand-in.
    bakeRevPhoto: vi.fn(
      (
        _source: unknown,
        _media: unknown,
        _frame: unknown,
        layers: unknown[],
        _photos: unknown,
        strokes: unknown[] = [],
        base?: unknown
      ) => (layers.length || strokes.length || base ? { baked: true } : null)
    ),
    encodeCanvas: vi.fn(
      async () => new Blob(['baked'], { type: 'image/webp' })
    ),

    readImageSize: vi.fn(async () => ({ width: 1080, height: 1920 })),
    prepareRevImage: vi.fn(async () => ({
      blob: new Blob(['small'], { type: 'image/webp' }),
      mimeType: 'image/webp',
      width: 1080,
      height: 1920,
    })),
    loadImage: vi.fn(async () => ({})),
    readVideoDetails: vi.fn(async () => ({
      durationMs: 5000,
      width: 1080,
      height: 1920,
    })),
    // Some phones never show a video's picture to take a still from.
    captureVideoFrame: vi.fn(async () => {
      throw new Error("This video's picture couldn't be read.");
    }),
    renderRevPoster: vi.fn(async () => ({
      blob: new Blob(['poster'], { type: 'image/jpeg' }),
      width: 360,
      height: 640,
    })),
  };
});

vi.mock('../../utils/revQdn', () => ({
  publishRevBatch: vi.fn(async () => []),
}));

vi.mock('../../utils/revDrafts', () =>
  import('../../test/revDraftsMock').then((m) => m.revDraftsModuleMock())
);

vi.mock('../../hooks/useRevTray', () => ({
  refreshRevTray: vi.fn(),
}));

// Stable, like the real hook: a new function each render would refetch
// forever.
const fetchFollowedNames = vi.hoisted(() => async () => [] as string[]);

vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => fetchFollowedNames,
}));

vi.mock('../../hooks/useMentionSearch', () => ({
  useMentionSearch: () => ({
    suggestions: ['bob'],
    isSearching: false,
    search: () => undefined,
    reset: () => undefined,
  }),
}));

vi.mock('../../hooks/useLinkPreview', () => ({
  useLinkPreview: (url: string) => ({ kind: 'Web', title: url }),
}));

const getMediaInfo = vi.hoisted(() => async () => null);

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ getMediaInfo }),
}));

// A small cap, so reaching it doesn't take forty captions. No other test
// here adds more than three.
vi.mock('../../constants/revs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../constants/revs')>()),
  REV_MAX_LAYERS: 3,
}));

// The emoji picker's file failed to download (Torq was updated meanwhile).
vi.mock('../../components/EmojiPickerModule', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

import { showError, useGlobal, usePublish } from 'qapp-core';
import { RevEditor } from '../../components/revs/RevEditor';
import { REV_MAX_BATCH } from '../../constants/revs';
import { revEditorSeedAtom } from '../../state/global/revCompose';
import { makeGlobalMock } from '../../test/qappCoreMock';
import {
  peekRevDraftMock,
  failNextRevDraftLoad,
  resetRevDraftsMock,
  seedRevDraftMock,
} from '../../test/revDraftsMock';
import {
  choose,
  draftRev,
  photo,
  renderEditor,
  thumbs,
} from '../../test/revEditor';

/** A photo or video GO's share sheet sent (OPEN_REV_COMPOSER). */
describe('RevEditor with a sent file', () => {
  const store = getDefaultStore();

  beforeEach(() => {
    resetRevDraftsMock();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    vi.mocked(usePublish).mockReturnValue({
      publishMultipleResources: vi.fn(),
    } as unknown as ReturnType<typeof usePublish>);
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:picked'),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    store.set(revEditorSeedAtom, null);
    vi.unstubAllGlobals();
  });

  it('starts from it, as if it was picked, and lets it go', async () => {
    store.set(revEditorSeedAtom, photo());
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    expect(
      await screen.findByRole('button', { name: 'Add text' })
    ).toBeInTheDocument();
    expect(store.get(revEditorSeedAtom)).toBeNull();
  });

  it('adds it to the Rev being made as a new Rev, and edits that one', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    await screen.findByRole('button', { name: 'Add text' });

    act(() => store.set(revEditorSeedAtom, photo('shared.jpg')));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    expect(store.get(revEditorSeedAtom)).toBeNull();
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['sunset.jpg', 'shared.jpg']);
    expect(showError).not.toHaveBeenCalled();
  });

  it('keeps a caption being typed when one arrives, then shows the new Rev', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add text' }));
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'half typed' },
    });

    act(() => store.set(revEditorSeedAtom, photo('shared.jpg')));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    expect(screen.queryByLabelText('Rev text')).toBeNull();
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    const [first, second] = peekRevDraftMock('alice')!.revs;
    expect(first.edit.layers).toEqual([
      expect.objectContaining({ type: 'text', text: 'half typed' }),
    ]);
    expect(second.edit.layers).toEqual([]);
  });

  it('waits for a finger on the stage to let go', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'));
    await screen.findByRole('button', { name: 'Add text' });
    const stage = document.querySelector('[data-rev-stage]') as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 30, clientY: 40 });

    act(() => store.set(revEditorSeedAtom, photo('shared.jpg')));
    await act(async () => undefined);
    expect(thumbs()).toHaveLength(1);

    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 30, clientY: 40 });
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    const [moved, shared] = peekRevDraftMock('alice')!.revs;
    expect(moved.edit.frame.media).toMatchObject({ x: 630, y: 1080 });
    expect(shared.media.fileName).toBe('shared.jpg');
  });

  it('waits for the draft, then joins it as a new Rev', async () => {
    seedRevDraftMock(
      { name: 'alice', revs: [draftRev('r1')], active: 0, updatedAt: 1 },
      { r1: { file: photo('kept.jpg'), still: null } }
    );
    store.set(revEditorSeedAtom, photo('shared.jpg'));
    renderEditor(<RevEditor open onClose={vi.fn()} />);

    await waitFor(() => expect(thumbs()).toHaveLength(2));
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['kept.jpg', 'shared.jpg']);
  });

  it('says when it starts a new Rev beside a draft that couldn’t be opened', async () => {
    seedRevDraftMock(
      { name: 'alice', revs: [draftRev('r1')], active: 0, updatedAt: 1 },
      { r1: { file: photo('kept.jpg'), still: null } }
    );
    failNextRevDraftLoad('unreadable');
    store.set(revEditorSeedAtom, photo('shared.jpg'));
    renderEditor(<RevEditor open onClose={vi.fn()} />);

    await waitFor(() => expect(thumbs()).toHaveLength(1));
    expect(showError).toHaveBeenCalledWith(
      "Your draft couldn't be opened on this device. Starting a new Rev won't replace it."
    );
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['r1.jpg']);
  });

  it('says so when the set is already full', async () => {
    const revs = Array.from({ length: REV_MAX_BATCH }, (_, index) =>
      draftRev(`r${index}`)
    );
    seedRevDraftMock(
      { name: 'alice', revs, active: 0, updatedAt: 1 },
      Object.fromEntries(
        revs.map((rev) => [rev.id, { file: photo(), still: null }])
      )
    );
    store.set(revEditorSeedAtom, photo('shared.jpg'));
    renderEditor(<RevEditor open onClose={vi.fn()} />);

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        `This set already has ${REV_MAX_BATCH} Revs. Share them or take one out to add this photo or video.`
      )
    );
    expect(thumbs()).toHaveLength(REV_MAX_BATCH);
    expect(store.get(revEditorSeedAtom)).toBeNull();
  });

  it('puts it through the same checks as a picked file', async () => {
    store.set(
      revEditorSeedAtom,
      new File(['gif'], 'dance.gif', { type: 'image/gif' })
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Choose a photo (JPEG, PNG, or WebP) or a video.'
      )
    );
    expect(screen.getByText('Choose a photo or video')).toBeInTheDocument();
    expect(store.get(revEditorSeedAtom)).toBeNull();
    expect(peekRevDraftMock('alice')).toBeNull();
  });
});
