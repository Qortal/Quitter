import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
    // The photo goes up as it was picked, so the posted order can be read.
    prepareRevImage: vi.fn(async (file: File) => ({
      blob: file,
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

// As the real one: a set gets an id and each Rev its place.
vi.mock('../../utils/revQdn', () => ({
  publishRevBatch: vi.fn(async ({ items }: { items: unknown[] }) =>
    items.map((_, index) => ({
      identifier: `rev-${index + 1}`,
      document: {},
      ...(items.length > 1 && { batchId: 'set1', batchIndex: index }),
    }))
  ),
}));

vi.mock('../../utils/revDrafts', () =>
  import('../../test/revDraftsMock').then((m) => m.revDraftsModuleMock())
);

vi.mock('../../hooks/useRevTray', () => ({
  refreshRevTray: vi.fn(),
}));

vi.mock('../../utils/revReadiness', () => ({
  prepareRev: vi.fn(async () => null),
}));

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

const getMediaInfo = vi.hoisted(() => async () => null);

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ getMediaInfo }),
}));

// The GIF library needs Qortal; only whether it is open matters here.
vi.mock('../../components/GifPicker', async () => {
  const { createElement } = await import('react');
  return {
    GifPicker: ({ open }: { open: boolean }) =>
      open
        ? createElement('div', { role: 'dialog', 'aria-label': 'GIF picker' })
        : null,
  };
});

// jsdom can't draw: stills come from the stage video as these say, and
// thumbnails can't be made unless a test says so.
vi.mock('../../utils/revEditorPictures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revEditorPictures')>()),
  makeRevThumb: vi.fn(async () => null),
  stillFromVideo: vi.fn(
    async () => new Blob(['still'], { type: 'image/jpeg' })
  ),
}));

// A small cap, so reaching it doesn't take forty captions.
vi.mock('../../constants/revs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../constants/revs')>()),
  REV_MAX_LAYERS: 3,
}));

import { act } from '@testing-library/react';
import { showError, showSuccess, useGlobal, usePublish } from 'qapp-core';
import { RevEditor } from '../../components/revs/RevEditor';
import { revOwnPendingAtom } from '../../state/global/revs';
import { revShareOfferAtom } from '../../state/global/revShareOffer';
import { revPostOfferAtom } from '../../state/global/settings';
import { publishRevBatch } from '../../utils/revQdn';
import { prepareRev } from '../../utils/revReadiness';
import {
  captureVideoFrame,
  prepareRevImage,
  readImageSize,
  renderRevPoster,
} from '../../utils/revMedia';
import { makeRevThumb, stillFromVideo } from '../../utils/revEditorPictures';
import { REV_MAX_BATCH, REV_MAX_LAYERS } from '../../constants/revs';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { FriendlyError } from '../../utils/friendlyError';
import { peekRevDraftMock, resetRevDraftsMock } from '../../test/revDraftsMock';
import {
  choose,
  clip,
  photo,
  renderEditor,
  thumbs,
} from '../../test/revEditor';

/** The names of the files the last Share posted, in order. */
function sharedNames() {
  const [params] = vi.mocked(publishRevBatch).mock.lastCall!;
  return params.items.map((item) => (item.media.file as File).name);
}

async function addCaption(text: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
  fireEvent.change(screen.getByLabelText('Rev text'), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
}

/** The video on the stage starts to show its picture. */
function playStageVideo() {
  const video = document.querySelector('video')!;
  Object.defineProperty(video, 'readyState', {
    value: 4,
    configurable: true,
  });
  fireEvent(video, new Event('loadeddata'));
  return video;
}

/** The stage's own area, which takes the gestures. */
function stageArea() {
  return document.querySelector('[data-rev-stage]')!.parentElement!
    .parentElement as HTMLElement;
}

const MB = 1024 * 1024;

/** A video file that says it is this big. */
function bigClip(name: string, bytes: number) {
  const file = clip(name);
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}

describe('RevEditor sets', () => {
  const store = getDefaultStore();

  beforeEach(() => {
    resetRevDraftsMock();
    store.set(revOwnPendingAtom, []);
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
    vi.unstubAllGlobals();
  });

  it('makes each picked file its own Rev, in the order picked', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'), clip('c.mp4'));
    await waitFor(() => expect(thumbs()).toHaveLength(3));
    expect(thumbs().map((thumb) => thumb.getAttribute('aria-label'))).toEqual([
      'Rev 1 of 3',
      'Rev 2 of 3',
      'Rev 3 of 3, video',
    ]);
    expect(thumbs()[0]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('rev-share')).toHaveTextContent('Share 3 Revs');

    // More join the end, and the first of them is the one edited.
    choose(photo('d.jpg'), photo('e.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(5));
    expect(thumbs()[3]).toHaveAttribute('aria-current', 'true');
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['a.jpg', 'b.jpg', 'c.mp4', 'd.jpg', 'e.jpg']);
  });

  it('holds up to ten, and says what was left out', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(
      ...Array.from({ length: REV_MAX_BATCH + 2 }, (_, index) =>
        photo(`p${index}.jpg`)
      )
    );
    await waitFor(() => expect(thumbs()).toHaveLength(REV_MAX_BATCH));
    expect(showError).toHaveBeenCalledWith(
      `2 files were left out. A set holds up to ${REV_MAX_BATCH} Revs.`
    );
    expect(
      screen.queryByRole('button', { name: 'Add another Rev' })
    ).toBeNull();

    choose(photo('one-more.jpg'));
    await waitFor(() =>
      expect(showError).toHaveBeenLastCalledWith(
        `1 file was left out. A set holds up to ${REV_MAX_BATCH} Revs.`
      )
    );
    expect(thumbs()).toHaveLength(REV_MAX_BATCH);
  });

  it('stays at ten when Undo puts a Rev back while a pick is checked', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(
      ...Array.from({ length: REV_MAX_BATCH }, (_, index) =>
        photo(`p${index}.jpg`)
      )
    );
    await waitFor(() => expect(thumbs()).toHaveLength(REV_MAX_BATCH));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Rev 1' }));

    let checked: (() => void) | undefined;
    vi.mocked(readImageSize).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          checked = () => resolve({ width: 1080, height: 1920 });
        })
    );
    vi.mocked(URL.createObjectURL).mockReturnValueOnce('blob:late');
    choose(photo('late.jpg'));
    await waitFor(() => expect(checked).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(thumbs()).toHaveLength(REV_MAX_BATCH);

    await act(async () => checked?.());
    await waitFor(() =>
      expect(showError).toHaveBeenLastCalledWith(
        `1 file was left out. A set holds up to ${REV_MAX_BATCH} Revs.`
      )
    );
    expect(thumbs()).toHaveLength(REV_MAX_BATCH);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:late');
  });

  it('gives no place in a full set to a file that can’t be used', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(
      new File(['gif'], 'dance.gif', { type: 'image/gif' }),
      ...Array.from({ length: REV_MAX_BATCH }, (_, index) =>
        photo(`p${index}.jpg`)
      )
    );
    await waitFor(() => expect(thumbs()).toHaveLength(REV_MAX_BATCH));
    expect(showError).toHaveBeenCalledWith(
      'Choose a photo (JPEG, PNG, or WebP) or a video.'
    );

    // Full now: one that can't be used and one that can, both counted.
    choose(new File(['gif'], 'spin.gif', { type: 'image/gif' }), photo());
    await waitFor(() =>
      expect(showError).toHaveBeenLastCalledWith(
        `Choose a photo (JPEG, PNG, or WebP) or a video. 1 file was left out. A set holds up to ${REV_MAX_BATCH} Revs.`
      )
    );
  });

  it('adds the files it can, and says which it could not', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(
      photo('a.jpg'),
      new File(['gif'], 'dance.gif', { type: 'image/gif' }),
      new File(['gif'], 'spin.gif', { type: 'image/gif' })
    );
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "2 files couldn't be used. Choose a photo (JPEG, PNG, or WebP) or a video."
      )
    );
    expect(thumbs()).toHaveLength(1);
  });

  it('keeps each Rev’s edits and undo steps to itself', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));

    await addCaption('First');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();

    fireEvent.click(thumbs()[1]);
    expect(screen.queryByRole('button', { name: /Edit text/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();

    fireEvent.click(thumbs()[0]);
    expect(
      screen.getByRole('button', { name: 'Edit text: First' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('button', { name: /Edit text/ })).toBeNull();
  });

  it('puts the GIF picker away when another Rev is picked', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    fireEvent.click(screen.getByRole('button', { name: 'GIF' }));
    expect(screen.getByRole('dialog', { name: 'GIF picker' })).toBeVisible();

    fireEvent.click(thumbs()[1]);
    expect(screen.queryByRole('dialog', { name: 'GIF picker' })).toBeNull();
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
  });

  it('takes a Rev out at once, and puts it back with Undo', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    // A set of one is thrown away with Discard draft instead.
    expect(screen.queryByRole('button', { name: /^Remove Rev/ })).toBeNull();

    choose(photo('b.jpg'), photo('c.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(3));
    // b is being edited; work on it goes with it, and comes back with it.
    await addCaption('Keep me');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Rev 2' }));
    expect(screen.queryByText('Remove this Rev?')).toBeNull();
    expect(thumbs()).toHaveLength(2);
    // The one after it is edited next.
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['a.jpg', 'c.jpg']);

    expect(screen.getByRole('status')).toHaveTextContent('Rev removed');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(thumbs()).toHaveLength(3);
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    expect(
      screen.getByRole('button', { name: 'Edit text: Keep me' })
    ).toBeInTheDocument();
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    // Its undo steps came back with it.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('button', { name: /Edit text/ })).toBeNull();
  });

  it('forgets a Rev taken out once the moment to put it back has passed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderEditor(<RevEditor open onClose={vi.fn()} />);
      choose(photo('a.jpg'), photo('b.jpg'));
      await waitFor(() => expect(thumbs()).toHaveLength(2));
      fireEvent.click(screen.getByRole('button', { name: 'Remove Rev 1' }));
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();

      await act(() => vi.advanceTimersByTimeAsync(8000));
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
      expect(URL.revokeObjectURL).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands the focus to the next thumb after one is taken out with Delete', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'), photo('c.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(3));
    thumbs()[1].focus();
    fireEvent.keyDown(thumbs()[1], { key: 'Delete' });
    expect(thumbs()).toHaveLength(2);
    expect(thumbs()[1]).toHaveFocus();
    expect(thumbs()[1]).toHaveAccessibleName('Rev 2 of 2');
  });

  it('posts a set in the order the thumbs were dragged to', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'), photo('c.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(3));

    const [first] = thumbs();
    fireEvent.pointerDown(first, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 0,
    });
    fireEvent.pointerMove(first, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 10,
    });
    fireEvent.pointerMove(first, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 84,
    });
    fireEvent.pointerUp(first, { pointerId: 1, pointerType: 'mouse' });
    // The Rev being edited moved with its thumb.
    expect(thumbs()[2]).toHaveAttribute('aria-current', 'true');
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['b.jpg', 'c.jpg', 'a.jpg']);

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(1));
    expect(sharedNames()).toEqual(['b.jpg', 'c.jpg', 'a.jpg']);
  });

  it('moves a Rev along with Alt and an arrow key', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    const [first] = thumbs();
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight', altKey: true });
    expect(thumbs()[1]).toHaveFocus();

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(1));
    expect(sharedNames()).toEqual(['b.jpg', 'a.jpg']);
  });

  it('caps captions and stickers for each Rev on its own', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    for (let index = 0; index < REV_MAX_LAYERS; index++) {
      await addCaption(`Line ${index}`);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
    expect(showError).toHaveBeenCalledWith(
      `A Rev can hold up to ${REV_MAX_LAYERS} captions and stickers.`
    );

    fireEvent.click(thumbs()[1]);
    vi.mocked(showError).mockClear();
    await addCaption('Room here');
    expect(showError).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Edit text: Room here' })
    ).toBeInTheDocument();
  });

  it('shares the whole set with one approval, and shows it as yours at once', async () => {
    // With the feed offer turned off in Settings, a toast says it's posted.
    store.set(revShareOfferAtom, null);
    store.set(revPostOfferAtom, false);
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('a.jpg'), clip('b.mp4'), photo('c.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(3));
    // The video is on the stage, so its frame makes its poster.
    fireEvent.click(thumbs()[1]);
    Object.defineProperty(document.querySelector('video')!, 'readyState', {
      value: 4,
    });

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(publishRevBatch).toHaveBeenCalledTimes(1);
    const [params] = vi.mocked(publishRevBatch).mock.calls[0];
    expect(params.userName).toBe('alice');
    expect(params.items.map((item) => item.media.type)).toEqual([
      'image',
      'video',
      'image',
    ]);
    expect(showSuccess).toHaveBeenCalledWith('3 Revs posted');
    expect(store.get(revShareOfferAtom)).toBeNull();
    store.set(revPostOfferAtom, true);

    const rows = [0, 1, 2].map((index) =>
      expect.objectContaining({
        name: 'alice',
        identifier: `rev-${index + 1}`,
        batchId: 'set1',
        batchIndex: index,
      })
    );
    expect(store.get(revOwnPendingAtom)).toEqual(rows);
    // Each is fetched straight away, in order.
    expect(vi.mocked(prepareRev).mock.calls).toEqual(
      rows.map((row) => [row, { soon: true }])
    );
    expect(peekRevDraftMock('alice')).toBeNull();
  });

  it('asks before sharing a very large set', async () => {
    // Both videos have stills, so their posters need no stage.
    const still = new Blob(['still'], { type: 'image/jpeg' });
    vi.mocked(captureVideoFrame)
      .mockResolvedValueOnce(still)
      .mockResolvedValueOnce(still);
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(bigClip('a.mp4', 80 * MB), bigClip('b.mp4', 80 * MB));
    await waitFor(() => expect(thumbs()).toHaveLength(2));

    fireEvent.click(screen.getByTestId('rev-share'));
    expect(screen.getByText('Share 2 Revs?')).toBeInTheDocument();
    expect(
      screen.getByText(
        "Together they come to about 160 MB. Uploading may take a while, and everyone who watches downloads them all. Keep Torq open until they're posted."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(publishRevBatch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('rev-share'));
    const dialog = screen.getByRole('dialog', { name: 'Share 2 Revs?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(1));
  });

  it('takes a still for each video from the stage, so one Share posts them all', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    // None of these phones' videos gives a still when picked.
    choose(clip('a.mp4'), photo('b.jpg'), clip('c.mp4'), clip('d.mp4'));
    await waitFor(() => expect(thumbs()).toHaveLength(4));

    fireEvent.click(screen.getByTestId('rev-share'));
    // Each video without a still is shown in turn until it plays.
    for (const index of [0, 2, 3]) {
      await waitFor(() =>
        expect(thumbs()[index]).toHaveAttribute('aria-current', 'true')
      );
      playStageVideo();
    }
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(1));
    expect(showError).not.toHaveBeenCalled();
    expect(stillFromVideo).toHaveBeenCalledTimes(3);
    expect(sharedNames()).toEqual(['a.mp4', 'b.jpg', 'c.mp4', 'd.mp4']);
    // Each poster was drawn from its still.
    expect(renderRevPoster).toHaveBeenCalledTimes(4);
  });

  it('takes a video’s still when it plays on the stage, for its thumb', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(clip('a.mp4'));
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    expect(thumbs()[0].querySelector('img')).toBeNull();

    playStageVideo();
    await waitFor(() =>
      expect(thumbs()[0].querySelector('img')).toHaveAttribute(
        'src',
        'blob:picked'
      )
    );
    expect(stillFromVideo).toHaveBeenCalledWith(
      document.querySelector('video')
    );
  });

  it('shows the Rev that could not be made ready, and says which', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    // The video has no still, and its picture never shows on the stage.
    choose(photo('a.jpg'), clip('b.mp4'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    expect(thumbs()[0]).toHaveAttribute('aria-current', 'true');

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() =>
      expect(thumbs()[1]).toHaveAttribute('aria-current', 'true')
    );
    fireEvent(document.querySelector('video')!, new Event('error'));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "Rev 2: This video's picture couldn't be read yet. Let it play for a moment, then share again."
      )
    );
    expect(publishRevBatch).not.toHaveBeenCalled();
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('rev-share')).not.toBeDisabled();
  });

  it('shows the Rev a publish turned down', async () => {
    // As RevBatchItemError, a FriendlyError with the Rev's place.
    vi.mocked(publishRevBatch).mockRejectedValueOnce(
      Object.assign(
        new FriendlyError(
          "Rev 1 couldn't be prepared. Choose its photo or video again."
        ),
        { revIndex: 0 }
      )
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    fireEvent.click(thumbs()[1]);

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "Rev 1 couldn't be prepared. Choose its photo or video again."
      )
    );
    expect(thumbs()[0]).toHaveAttribute('aria-current', 'true');
  });

  it('keeps a picture being moved on its own Rev when another thumb is tapped', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    const area = stageArea();
    const stage = document.querySelector('[data-rev-stage]') as HTMLElement;

    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 30, clientY: 40 });
    // A second finger lands on the strip while the first holds the photo.
    expect(screen.getByTestId('rev-strip').closest('[inert]')).not.toBeNull();
    fireEvent.click(thumbs()[1]);
    expect(thumbs()[0]).toHaveAttribute('aria-current', 'true');
    fireEvent.pointerUp(area, { pointerId: 1, clientX: 30, clientY: 40 });

    expect(screen.getByTestId('rev-strip').closest('[inert]')).toBeNull();
    const [first, second] = peekRevDraftMock('alice')!.revs;
    // jsdom draws nothing, so the editor reads a stage scale of 1/3.
    expect(first.edit.frame.media).toMatchObject({ x: 630, y: 1080 });
    expect(second.edit.frame.media).toMatchObject({ x: 540, y: 960 });

    // Let go, the strip works again.
    fireEvent.click(thumbs()[1]);
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
  });

  it('changes nothing while the set is being posted', async () => {
    let ready = () => {};
    vi.mocked(prepareRevImage).mockImplementationOnce(
      (file: File) =>
        new Promise((resolve) => {
          ready = () =>
            resolve({
              blob: file,
              mimeType: 'image/webp',
              width: 1080,
              height: 1920,
            });
        })
    );
    // What publishRevBatch throws when Hub's retry window is closed.
    vi.mocked(publishRevBatch).mockRejectedValueOnce(
      new FriendlyError("These Revs didn't all finish posting.")
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() =>
      expect(screen.getByTestId('rev-share')).toHaveTextContent(
        'Preparing 1 of 2'
      )
    );
    // The tools, the like choice and the stage are all still.
    expect(
      screen
        .getByRole('button', { name: 'Add text', hidden: true })
        .closest('[inert]')
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Like button: heart' })
    ).toBeDisabled();
    const stage = document.querySelector('[data-rev-stage]') as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 30, clientY: 40 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 30, clientY: 40 });

    ready();
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "These Revs didn't all finish posting."
      )
    );
    expect(peekRevDraftMock('alice')!.revs[0].edit.frame.media).toMatchObject({
      x: 540,
      y: 960,
    });
  });

  it('shows small thumbnails in the strip, and lets them go', async () => {
    vi.mocked(makeRevThumb).mockImplementation(
      async () => new Blob(['thumb'], { type: 'image/webp' })
    );
    vi.mocked(URL.createObjectURL).mockImplementation((blob) =>
      (blob as Blob).type === 'image/webp' ? 'blob:thumb' : 'blob:picked'
    );
    const view = renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    await waitFor(() =>
      expect(thumbs().map((thumb) => thumb.querySelector('img')?.src)).toEqual([
        'blob:thumb',
        'blob:thumb',
      ])
    );
    // Made from each photo once.
    expect(makeRevThumb).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(
      vi
        .mocked(URL.revokeObjectURL)
        .mock.calls.filter(([url]) => url === 'blob:thumb')
    ).toHaveLength(2);
  });

  it('gives a new Rev the like emoji the set uses', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Like button: heart' })
    );
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Like button' })).getByRole(
        'radio',
        { name: '🔥' }
      )
    );

    choose(photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    expect(
      screen.getByRole('button', { name: 'Like button: 🔥' })
    ).toBeInTheDocument();
  });
});
