import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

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
  publishRevBatch: vi.fn(async ({ items }: { items: unknown[] }) =>
    items.map((_, index) => ({ identifier: `rev-${index + 1}`, document: {} }))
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

const getMediaInfo = vi.hoisted(() => async () => null);

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ getMediaInfo }),
}));

import { showError, useGlobal, usePublish } from 'qapp-core';
import { RevEditor } from '../../components/revs/RevEditor';
import { publishRevBatch } from '../../utils/revQdn';
import { renderRevPoster } from '../../utils/revMedia';
import {
  clearRevDraft,
  createRevDraftAutosave,
  deleteRevDraftFiles,
  loadRevDraft,
  type RevDraftAutosave,
  type RevDraftItem,
} from '../../utils/revDrafts';
import type { RevLayer } from '../../utils/revLayers';
import type { RevStroke } from '../../utils/revDrawing';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { FriendlyError } from '../../utils/friendlyError';
import {
  failNextRevDraftFile,
  failNextRevDraftLoad,
  holdRevDraftFiles,
  peekRevDraftMock,
  resetRevDraftsMock,
  seedRevDraftMock,
  setRevDraftsSupportedMock,
} from '../../test/revDraftsMock';
import {
  choose,
  clip,
  draftRev,
  photo,
  renderEditor,
  thumbs,
} from '../../test/revEditor';

function signIn(name: string) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: name }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
}

const caption: RevLayer = {
  id: 'c1',
  type: 'text',
  z: 1,
  x: 540,
  y: 700,
  scale: 1,
  rotation: 0,
  text: 'Hello',
  style: 'classic',
  color: '#ffffff',
  background: 'none',
  align: 'center',
  size: 64,
};

const stroke: RevStroke = {
  brush: 'pen',
  color: '#ff0000',
  size: 22,
  points: [10, 10, 200, 200],
};

/** A photo with a caption, a drawing and 🔥, then a video; the video open. */
function seedTwo() {
  const first: RevDraftItem = draftRev('r1', {
    edit: {
      frame: {
        background: '#000000',
        media: { x: 600, y: 900, scale: 1.4, rotation: 10 },
      },
      layers: [caption],
      strokes: [stroke],
    },
    likeEmoji: '🔥',
  });
  const second: RevDraftItem = draftRev('r2', {
    media: {
      type: 'video',
      mimeType: 'video/mp4',
      width: 720,
      height: 1280,
      durationMs: 5000,
      fileName: 'r2.mp4',
      size: 4,
    },
  });
  seedRevDraftMock(
    { name: 'alice', revs: [first, second], active: 1, updatedAt: 1 },
    {
      r1: { file: photo('one.jpg'), still: null },
      r2: { file: clip('two.mp4'), still: new Blob(['still']) },
    }
  );
  return { first, second };
}

describe('RevEditor drafts', () => {
  const publishMultipleResources = vi.fn();
  let urls = 0;

  beforeEach(() => {
    resetRevDraftsMock();
    signIn('alice');
    vi.mocked(usePublish).mockReturnValue({
      publishMultipleResources,
    } as unknown as ReturnType<typeof usePublish>);
    urls = 0;
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => `blob:${++urls}`),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens on the draft exactly as it was left', async () => {
    const { first } = seedTwo();
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    // Opening the draft takes a moment; the picker never shows.
    expect(screen.getByLabelText('Opening your draft')).toBeInTheDocument();
    expect(screen.queryByText('Choose a photo or video')).toBeNull();

    await waitFor(() => expect(thumbs()).toHaveLength(2));
    // The video was the one being edited.
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    expect(document.querySelector('video')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();

    fireEvent.click(thumbs()[0]);
    expect(
      screen.getByRole('button', { name: 'Edit text: Hello' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Like button: 🔥' })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(1));
    const { items } = vi.mocked(publishRevBatch).mock.calls[0][0];
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      frame: first.edit.frame,
      layers: [caption],
      likeEmoji: '🔥',
    });
    // Its drawing is drawn into the photo itself; the caption isn't.
    expect(await (items[0].media.file as Blob).text()).toBe('baked');
    expect(items[0].baked).toEqual({ layers: [], drawing: true });
    expect(items[1]).toMatchObject({
      media: { type: 'video', durationMs: 5000, width: 720, height: 1280 },
      likeEmoji: null,
    });
    // The drawing is drawn into the photo's poster.
    expect(vi.mocked(renderRevPoster).mock.calls[0][3]).toEqual([stroke]);
  });

  it.each([
    ['the close button', () => fireEvent.click(screen.getByLabelText('Close'))],
    [
      'Escape',
      () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }),
    ],
    [
      'a tap outside',
      () => {
        const container = document.querySelector('.MuiDialog-container')!;
        fireEvent.mouseDown(container);
        fireEvent.click(container);
      },
    ],
  ])('keeps the draft without asking when closed with %s', async (_, close) => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));

    close();
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['a.jpg', 'b.jpg']);
  });

  it('opens again on what was left after closing', async () => {
    const first = renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'Still here' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(thumbs()[1]);
    first.unmount();

    renderEditor(<RevEditor open onClose={vi.fn()} />);
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    expect(thumbs()[1]).toHaveAttribute('aria-current', 'true');
    fireEvent.click(thumbs()[0]);
    expect(
      screen.getByRole('button', { name: 'Edit text: Still here' })
    ).toBeInTheDocument();
  });

  it('throws the draft away only once that is confirmed', async () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    expect(screen.getByText('Discard these 2 Revs?')).toBeInTheDocument();
    // Enter straight after the bin mustn't throw it away.
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(
      screen.getByText(
        'Your draft and everything on it will be deleted from this device.'
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByText('Discard these 2 Revs?')).toBeNull()
    );
    expect(peekRevDraftMock('alice')?.revs).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
    expect(clearRevDraft).toHaveBeenCalledWith('alice');
    expect(peekRevDraftMock('alice')).toBeNull();
  });

  it('keeps the set and what was reserved when Share fails, for the retry', async () => {
    vi.mocked(publishRevBatch).mockImplementationOnce(
      async ({ onReserved }) => {
        onReserved?.({ identifiers: ['id-a', 'id-b'], batchId: 'set1' });
        // What publishRevBatch throws when Hub's retry window is closed.
        throw new FriendlyError("These Revs didn't all finish posting.");
      }
    );
    const onClose = vi.fn();
    const view = renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "These Revs didn't all finish posting."
      )
    );
    expect(onClose).not.toHaveBeenCalled();
    const draft = peekRevDraftMock('alice');
    expect(draft?.batchId).toBe('set1');
    expect(draft?.revs.map((rev) => rev.identifier)).toEqual(['id-a', 'id-b']);

    // Even after the editor is closed and opened again.
    view.unmount();
    renderEditor(<RevEditor open onClose={onClose} />);
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(2));
    const retry = vi.mocked(publishRevBatch).mock.calls[1][0];
    expect(retry.batchId).toBe('set1');
    expect(retry.items.map((item) => item.identifier)).toEqual([
      'id-a',
      'id-b',
    ]);
  });

  it('throws the draft away once the set is posted', async () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(clearRevDraft).toHaveBeenCalledWith('alice');
    expect(peekRevDraftMock('alice')).toBeNull();
  });

  it('says when a Rev has no room on this device, and asks before closing', async () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('kept.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    failNextRevDraftFile('quota');
    choose(photo('big.jpg'));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "There isn't room on this device to keep this Rev as a draft. Share it before you close the editor."
      )
    );
    // The draft keeps what it can.
    await waitFor(() =>
      expect(
        peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
      ).toEqual(['kept.jpg'])
    );

    // Its thumb says so.
    expect(thumbs()[1]).toHaveAccessibleName(
      'Rev 2 of 2, not kept on this device'
    );
    expect(thumbs()[0]).toHaveAccessibleName('Rev 1 of 2');

    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.getByText('Close and lose some Revs?')).toBeInTheDocument();
    expect(
      screen.getByText("Rev 2 isn't kept on this device and will be lost.")
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    expect(peekRevDraftMock('alice')?.revs).toHaveLength(1);
  });

  it('asks before closing when nothing of the Rev could be kept', async () => {
    failNextRevDraftFile('failed');
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo());
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "This Rev couldn't be kept as a draft on this device. Share it before you close the editor."
      )
    );
    expect(peekRevDraftMock('alice')).toBeNull();

    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.getByText('Discard this Rev?')).toBeInTheDocument();
    expect(
      screen.getByText(
        "It couldn't be kept as a draft on this device, so your photo or video and everything on it will be lost."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('asks before throwing a Rev away on a device that keeps no drafts', async () => {
    setRevDraftsSupportedMock(false);
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    // Nothing to open, so the picker shows at once.
    expect(screen.getByText('Choose a photo or video')).toBeInTheDocument();
    choose(photo());
    await screen.findByRole('button', { name: 'Add text' });

    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.getByText('Discard this Rev?')).toBeInTheDocument();
    expect(
      screen.getByText(
        "This device can't keep drafts, so your photo or video and everything on it will be lost."
      )
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('opens what is left of a draft whose files are partly gone', async () => {
    seedRevDraftMock(
      {
        name: 'alice',
        revs: [draftRev('r1'), draftRev('r2')],
        active: 0,
        updatedAt: 1,
      },
      { r2: { file: photo('two.jpg'), still: null } }
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    expect(showError).toHaveBeenCalledWith(
      "1 Rev from your draft couldn't be opened on this device."
    );
  });

  it('says so when none of a draft can be opened', async () => {
    seedRevDraftMock(
      { name: 'alice', revs: [draftRev('r1')], active: 0, updatedAt: 1 },
      {}
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    expect(
      await screen.findByText('Choose a photo or video')
    ).toBeInTheDocument();
    expect(showError).toHaveBeenCalledWith(
      "Your draft couldn't be opened on this device."
    );
  });

  it("opens only the signed-in name's draft", async () => {
    seedRevDraftMock(
      { name: 'bob', revs: [draftRev('r1')], active: 0, updatedAt: 1 },
      { r1: { file: photo(), still: null } }
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    expect(
      await screen.findByText('Choose a photo or video')
    ).toBeInTheDocument();
    expect(thumbs()).toHaveLength(0);
  });

  it('closes, keeping the draft, when another name signs in', async () => {
    const onClose = vi.fn();
    const view = renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('mine.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(1));

    signIn('bob');
    view.rerender(
      <ThemeProvider theme={createTheme()}>
        <RevEditor open onClose={onClose} />
      </ThemeProvider>
    );
    expect(onClose).toHaveBeenCalled();
    expect(peekRevDraftMock('alice')?.revs).toHaveLength(1);
    expect(peekRevDraftMock('bob')).toBeNull();
  });

  it('lets go of every picture when it closes', async () => {
    const view = renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), clip('b.mp4'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    const made = vi
      .mocked(URL.createObjectURL)
      .mock.results.map((result) => result.value as string);
    expect(made.length).toBeGreaterThanOrEqual(2);
    view.unmount();
    for (const url of made)
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
  });

  it('forgets a Rev taken out of the set, then its files once it is gone for good', async () => {
    const view = renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('a.jpg'), photo('b.jpg'));
    await waitFor(() =>
      expect(peekRevDraftMock('alice')?.revs).toHaveLength(2)
    );
    const [gone] = peekRevDraftMock('alice')!.revs;

    fireEvent.click(screen.getByRole('button', { name: 'Remove Rev 1' }));
    expect(thumbs()).toHaveLength(1);
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['b.jpg']);
    // It can still be put back, so its files stay for now.
    expect(deleteRevDraftFiles).not.toHaveBeenCalled();

    view.unmount();
    await waitFor(() =>
      expect(deleteRevDraftFiles).toHaveBeenCalledWith('alice', gone.id)
    );
  });

  it('lists a Rev in the draft only once its file is kept, and waits for that to close', async () => {
    const release = holdRevDraftFiles();
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo('big.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    // Still being written: the draft doesn't list it yet.
    expect(peekRevDraftMock('alice')).toBeNull();

    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.getByLabelText('Close')).toHaveAttribute('aria-busy', 'true');
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => release());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByText(/lose/)).toBeNull();
    expect(
      peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
    ).toEqual(['big.jpg']);
  });

  it('never empties the draft while a picked file is still being written', async () => {
    const release = holdRevDraftFiles();
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo('big.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    // The editor's one saver (mocks are cleared before each test).
    const [made] = vi.mocked(createRevDraftAutosave).mock.results;
    const saver = made.value as RevDraftAutosave;
    expect(saver.schedule).not.toHaveBeenCalledWith(
      expect.objectContaining({ revs: [] })
    );

    await act(async () => release());
    await waitFor(() =>
      expect(peekRevDraftMock('alice')?.revs).toHaveLength(1)
    );
  });

  /** A draft of one photo, r1, already on this device. */
  function seedOne() {
    seedRevDraftMock(
      { name: 'alice', revs: [draftRev('r1')], active: 0, updatedAt: 1 },
      { r1: { file: photo('one.jpg'), still: null } }
    );
  }

  it('keeps a Rev taken out, files and all, while the one picked after it is written', async () => {
    seedOne();
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    const release = holdRevDraftFiles();
    choose(photo('big.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(2));

    fireEvent.click(thumbs()[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Rev 1' }));
    // Nothing else is kept yet, so the draft still lists it for Undo.
    expect(peekRevDraftMock('alice')?.revs.map((rev) => rev.id)).toEqual([
      'r1',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => release());
    await waitFor(() =>
      expect(peekRevDraftMock('alice')?.revs).toHaveLength(2)
    );
    const loaded = await loadRevDraft('alice');
    expect(loaded && 'draft' in loaded && loaded.missing).toBe(0);
  });

  it('stops listing a Rev taken out once it is gone for good, though nothing else is kept', async () => {
    seedOne();
    const view = renderEditor(<RevEditor open onClose={vi.fn()} />);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    failNextRevDraftFile('failed');
    choose(photo('b.jpg'));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        expect.stringContaining("couldn't be kept as a draft")
      )
    );
    fireEvent.click(thumbs()[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Rev 1' }));
    expect(peekRevDraftMock('alice')?.revs).toHaveLength(1);

    view.unmount();
    await waitFor(() =>
      expect(deleteRevDraftFiles).toHaveBeenCalledWith('alice', 'r1')
    );
    // Never listed without its files.
    expect(peekRevDraftMock('alice')).toBeNull();
  });

  it('asks before closing when a file is still not kept after a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      holdRevDraftFiles();
      const onClose = vi.fn();
      renderEditor(<RevEditor open onClose={onClose} />);
      choose(photo('huge.jpg'));
      await waitFor(() => expect(thumbs()).toHaveLength(1));

      fireEvent.click(screen.getByLabelText('Close'));
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(screen.getByText('Discard this Rev?')).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['unreadable', "Your draft couldn't be opened on this device."],
    [
      'newer',
      "Your draft was saved by a newer version of Torq, so it can't be opened here.",
    ],
  ] as const)(
    'never saves over a draft it can’t open (%s)',
    async (error, text) => {
      seedTwo();
      failNextRevDraftLoad(error);
      const onClose = vi.fn();
      renderEditor(<RevEditor open onClose={onClose} />);
      expect(
        await screen.findByText(`${text} Starting a new Rev won't replace it.`)
      ).toBeInTheDocument();

      choose(photo('new.jpg'));
      await waitFor(() => expect(thumbs()).toHaveLength(1));
      fireEvent.click(screen.getByTestId('rev-share'));
      await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
      // Posting what was made here leaves the other draft as it was.
      expect(clearRevDraft).not.toHaveBeenCalled();
      expect(
        peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
      ).toEqual(['r1.jpg', 'r2.mp4']);
    }
  );

  it('opens a draft it couldn’t open once when asked to try again', async () => {
    seedTwo();
    failNextRevDraftLoad('unreadable');
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    expect(screen.queryByText(/couldn't be opened/)).toBeNull();

    // Kept as usual again.
    choose(photo('more.jpg'));
    await waitFor(() =>
      expect(peekRevDraftMock('alice')?.revs).toHaveLength(3)
    );
  });

  it('tries again when asked, even after the store failed to open', async () => {
    seedTwo();
    failNextRevDraftLoad('unreadable');
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    // The open that failed left drafts off; the store opens now.
    setRevDraftsSupportedMock(false);
    const load = vi.mocked(loadRevDraft).getMockImplementation()!;
    vi.mocked(loadRevDraft).mockImplementationOnce(async (name) => {
      setRevDraftsSupportedMock(true);
      return load(name);
    });

    fireEvent.click(retry);
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    choose(photo('more.jpg'));
    await waitFor(() =>
      expect(peekRevDraftMock('alice')?.revs).toHaveLength(3)
    );
  });

  it('offers no retry for a draft from a newer Torq', async () => {
    seedTwo();
    failNextRevDraftLoad('newer');
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    await screen.findByText(/newer version of Torq/);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('asks before closing what can’t be kept beside a draft it can’t open', async () => {
    seedTwo();
    failNextRevDraftLoad('unreadable');
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    await screen.findByText('Choose a photo or video');
    choose(photo('new.jpg'));
    await waitFor(() => expect(thumbs()).toHaveLength(1));

    fireEvent.click(screen.getByLabelText('Close'));
    expect(
      screen.getByText(
        "Your saved draft couldn't be opened, so this Rev can't be kept without replacing it. Your photo or video and everything on it will be lost."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
    expect(peekRevDraftMock('alice')?.revs).toHaveLength(2);
  });

  it('goes on without the draft when it takes too long to open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      seedTwo();
      vi.mocked(loadRevDraft).mockReturnValueOnce(new Promise(() => undefined));
      renderEditor(<RevEditor open onClose={vi.fn()} />);
      expect(screen.getByLabelText('Opening your draft')).toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(8000));
      expect(
        screen.getByText(
          "Your draft is taking too long to open. Starting a new Rev won't replace it."
        )
      ).toBeInTheDocument();
      choose(photo('new.jpg'));
      await waitFor(() => expect(thumbs()).toHaveLength(1));
      expect(
        peekRevDraftMock('alice')?.revs.map((rev) => rev.media.fileName)
      ).toEqual(['r1.jpg', 'r2.mp4']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says why nothing is kept for a Rev started without a name', async () => {
    // Signed out, as when GO's share sheet opens Torq without a name.
    signIn('');
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    await waitFor(() => expect(thumbs()).toHaveLength(1));

    fireEvent.click(screen.getByLabelText('Close'));
    expect(
      screen.getByText(
        "This Rev was started without a Qortal name, so it can't be kept as a draft. Your photo or video and everything on it will be lost."
      )
    ).toBeInTheDocument();
  });
});
