import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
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

// Torq post cards come from the node; here, straight from this.
vi.mock('../../utils/revPostCard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revPostCard')>()),
  loadRevPostCard: vi.fn(async () => ({ name: 'bob', text: 'Hi', at: 1 })),
  peekRevPostCard: vi.fn(() => null),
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

import { showError, showSuccess, useGlobal, usePublish } from 'qapp-core';
import { RevEditor } from '../../components/revs/RevEditor';
import { revOwnPendingAtom, revSeenAtom } from '../../state/global/revs';
import { revShareOfferAtom } from '../../state/global/revShareOffer';
import { publishRevBatch } from '../../utils/revQdn';
import { prepareRev } from '../../utils/revReadiness';
import { renderRevPoster } from '../../utils/revMedia';
import { loadRevPostCard } from '../../utils/revPostCard';
import { REV_MAX_LAYERS } from '../../constants/revs';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { fullScreenRequests, phoneInGo } from '../../test/goFullScreen';
import { goEndsFullScreen } from '../../test/goBack';
import { peekRevDraftMock, resetRevDraftsMock } from '../../test/revDraftsMock';

function renderEditor(ui: ReactElement) {
  return render(<ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>);
}

function choose(file: File) {
  fireEvent.change(screen.getByTestId('rev-file-input'), {
    target: { files: [file] },
  });
}

const photo = () => new File(['photo'], 'sunset.jpg', { type: 'image/jpeg' });

/** The one Rev the last Share posted. */
function sharedRev() {
  const [params] = vi.mocked(publishRevBatch).mock.lastCall!;
  expect(params.items).toHaveLength(1);
  return params.items[0];
}

/** Element.animate, which jsdom lacks, holding every motion until told. */
function holdMotion() {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const animate = vi.fn(() => ({ finished, cancel: vi.fn() }));
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: animate,
  });
  return {
    animate,
    finish,
    restore: () => {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    },
  };
}

async function addMention() {
  fireEvent.click(await screen.findByRole('button', { name: 'Add a sticker' }));
  fireEvent.click(screen.getByRole('button', { name: 'Mention' }));
  fireEvent.click(screen.getByRole('button', { name: '@bob' }));
  return screen.getByRole('button', { name: 'Mention @bob' });
}

describe('RevEditor', () => {
  const publishMultipleResources = vi.fn();

  beforeEach(() => {
    resetRevDraftsMock();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    vi.mocked(usePublish).mockReturnValue({
      publishMultipleResources,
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

  it('starts by asking for a photo or video', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    expect(
      await screen.findByText('Choose a photo or video')
    ).toBeInTheDocument();
  });

  it('refuses a GIF file', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(new File(['gif'], 'dance.gif', { type: 'image/gif' }));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Choose a photo (JPEG, PNG, or WebP) or a video.'
      )
    );
    expect(screen.getByText('Choose a photo or video')).toBeInTheDocument();
  });

  it('adds a caption to a photo and shares the Rev', async () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);

    choose(photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Add text' }));

    const field = screen.getByLabelText('Rev text');
    fireEvent.change(field, { target: { value: 'Hello @bob' } });
    fireEvent.click(screen.getByRole('button', { name: 'Strong' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(
      screen.getByRole('button', { name: 'Edit text: Hello @bob' })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('rev-share'));

    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(1));
    const params = vi.mocked(publishRevBatch).mock.calls[0][0];
    expect(params).toMatchObject({
      userName: 'alice',
      publishMultipleResources,
      items: [
        {
          media: {
            type: 'image',
            mimeType: 'image/webp',
            width: 1080,
            height: 1920,
          },
          poster: { width: 360, height: 640 },
          frame: { background: 'blur' },
        },
      ],
    });
    expect(sharedRev().layers).toEqual([
      expect.objectContaining({
        type: 'text',
        text: 'Hello @bob',
        style: 'strong',
      }),
    ]);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // Posted: the offer to share it to the feed says so, not a toast too.
    const store = getDefaultStore();
    expect(showSuccess).not.toHaveBeenCalledWith('Rev posted');
    expect(store.get(revShareOfferAtom)).toEqual({
      items: [
        expect.objectContaining({
          name: 'alice',
          identifier: 'rev-1',
          type: 'image',
        }),
      ],
      posters: [expect.any(String)],
    });
    store.set(revShareOfferAtom, null);
    // Your ring shows at once, bright until you watch the Rev yourself.
    expect(store.get(revOwnPendingAtom)).toEqual([
      expect.objectContaining({ name: 'alice', identifier: 'rev-1' }),
    ]);
    expect(store.get(revSeenAtom)['rev-1']).toBeUndefined();
    // It is fetched straight away, so a tap on your ring plays it at once.
    expect(prepareRev).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'alice', identifier: 'rev-1' }),
      { soon: true }
    );
    // A Rev shared on its own is not part of a set.
    expect(store.get(revOwnPendingAtom)[0]).not.toHaveProperty('batchId');
    // Posted, so there is no draft left.
    expect(peekRevDraftMock('alice')).toBeNull();
  });

  it('gives a caption a background in a colour of its own', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Add text' }));
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'Beach day' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Background' }));
    fireEvent.click(screen.getByRole('button', { name: 'Background #1d9bf0' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalledTimes(1));
    expect(sharedRev().layers).toEqual([
      expect.objectContaining({
        text: 'Beach day',
        color: '#ffffff',
        background: 'solid',
        backgroundColor: '#1d9bf0',
      }),
    ]);
  });

  it('keeps the photo its size while the keyboard is up', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    await screen.findByRole('button', { name: 'Add text' });
    const stage = document.querySelector('[data-rev-stage]')!;
    // The area holding the stage keeps a fixed height instead of following
    // the window down when the keyboard shrinks it.
    const area = stage.parentElement!.parentElement as HTMLElement;
    expect(area.style.bottom).toBe('auto');
    expect(area.style.height).toMatch(/px$/);
  });

  it('moves a caption with one finger and turns it with two', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Add text' }));
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'Spin me' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    const caption = screen.getByRole('button', { name: 'Edit text: Spin me' });
    // jsdom draws nothing, so the editor reads a stage scale of 1/3.
    fireEvent.pointerDown(caption, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(caption, { pointerId: 1, clientX: 30, clientY: 90 });
    fireEvent.pointerUp(caption, { pointerId: 1, clientX: 30, clientY: 90 });

    // Second gesture: one finger on the caption, one beside it, turning 30°.
    fireEvent.pointerDown(caption, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerDown(caption.parentElement!, {
      pointerId: 3,
      pointerType: 'touch',
      clientX: 200,
      clientY: 100,
    });
    fireEvent.pointerMove(caption, {
      pointerId: 3,
      pointerType: 'touch',
      clientX: 100 + 100 * Math.cos(Math.PI / 6),
      clientY: 100 + 100 * Math.sin(Math.PI / 6),
    });
    fireEvent.pointerUp(caption, { pointerId: 3, pointerType: 'touch' });
    fireEvent.pointerUp(caption, { pointerId: 2, pointerType: 'touch' });

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    const [layer] = sharedRev().layers;
    expect(layer.rotation).toBeCloseTo(30);
    expect(layer.scale).toBeCloseTo(1);
    // Moved by (30, 90) screen pixels, then a little with the pinch midpoint.
    expect(layer.x).toBeGreaterThan(540);
    expect(layer.y).toBeGreaterThan(768 + 200);
  });

  it('opens a caption for editing when it is tapped', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Add text' }));
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'Tap me' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    const caption = screen.getByRole('button', { name: 'Edit text: Tap me' });
    fireEvent.pointerDown(caption, { pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(caption, { pointerId: 1, clientX: 6, clientY: 5 });

    expect(screen.getByLabelText('Rev text')).toHaveValue('Tap me');
  });

  it('adds a mention sticker and a poll, and undoes them', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());

    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a sticker' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mention' }));
    fireEvent.click(screen.getByRole('button', { name: '@bob' }));
    expect(
      screen.getByRole('button', { name: 'Mention @bob' })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    fireEvent.change(screen.getByLabelText('Poll question'), {
      target: { value: 'Coffee or tea?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(
      screen.getByRole('button', { name: 'Poll sticker' })
    ).toBeInTheDocument();

    // One poll per Rev.
    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    expect(screen.getByRole('button', { name: 'Poll' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    fireEvent.change(screen.getByLabelText('Link address'), {
      target: { value: 'javascript:alert(1)' },
    });
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Link address'), {
      target: { value: 'qortal://APP/Q-Share' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(
      screen.getByRole('button', { name: 'Link sticker' })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('button', { name: 'Link sticker' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('button', { name: 'Poll sticker' })).toBeNull();

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    const [layer] = sharedRev().layers;
    expect(layer).toMatchObject({ type: 'mention', name: 'bob' });
  });

  it('restyles a mention sticker when it is tapped', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a sticker' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mention' }));
    fireEvent.click(screen.getByRole('button', { name: '@bob' }));

    const sticker = screen.getByRole('button', { name: 'Mention @bob' });
    fireEvent.pointerDown(sticker, { pointerId: 1, clientX: 1, clientY: 1 });
    fireEvent.pointerUp(sticker, { pointerId: 1, clientX: 1, clientY: 1 });

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    const [layer] = sharedRev().layers;
    expect(layer).toMatchObject({ type: 'mention', variant: 1 });
  });

  it('adds a Torq post as a card the Rev carries, with four looks', async () => {
    const url = 'qortal://APP/Torq/post/bob/post-1';
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a sticker' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    fireEvent.change(screen.getByLabelText('Link address'), {
      target: { value: url },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const card = await screen.findByRole('button', { name: 'Post card' });

    const tap = () => {
      fireEvent.pointerDown(card, { pointerId: 1, clientX: 1, clientY: 1 });
      fireEvent.pointerUp(card, { pointerId: 1, clientX: 1, clientY: 1 });
      const [layer] = peekRevDraftMock('alice')!.revs[0].edit.layers;
      return layer.type === 'link' ? layer.variant : null;
    };
    // It starts as the glass look, then goes through all four.
    expect([tap(), tap(), tap(), tap()]).toEqual([2, 3, 0, 1]);

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    expect(sharedRev().layers[0]).toMatchObject({
      type: 'link',
      url,
      variant: 1,
      post: { name: 'bob', text: 'Hi', at: 1 },
    });
  });

  it('keeps a post card that loads only after its link was added', async () => {
    const url = 'qortal://APP/Torq/post/bob/post-2';
    // The picker gives up on it; the editor's own try finds it.
    vi.mocked(loadRevPostCard)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ name: 'bob', text: 'Late', at: 2 });
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a sticker' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    fireEvent.change(screen.getByLabelText('Link address'), {
      target: { value: url },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByRole('button', { name: 'Post card' });
    await waitFor(() =>
      expect(peekRevDraftMock('alice')?.revs[0].edit.layers[0]).toMatchObject({
        post: { text: 'Late' },
      })
    );
    // Not an edit of yours: Undo takes the sticker away, not just its card.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('button', { name: 'Post card' })).toBeNull();
  });

  it('moves the photo itself when dragged off the stickers', async () => {
    const { container } = renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    await screen.findByRole('button', { name: 'Add text' });

    const stage = container.ownerDocument.querySelector(
      '[data-rev-stage]'
    ) as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 30, clientY: 40 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 30, clientY: 40 });

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    const { frame } = sharedRev();
    // jsdom draws nothing, so the editor reads a stage scale of 1/3.
    expect(frame.media).toMatchObject({ x: 540 + 90, y: 960 + 120 });
  });

  it('drops a caption left empty', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Add text' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('button', { name: /Edit text/ })).toBeNull();
  });

  it('keeps a Rev in progress as a draft when closed, without asking', async () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo());
    await screen.findByRole('button', { name: 'Add text' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByText('Discard this Rev?')).toBeNull();
    expect(onClose).toHaveBeenCalled();
    expect(peekRevDraftMock('alice')?.revs).toEqual([
      expect.objectContaining({
        media: expect.objectContaining({
          type: 'image',
          fileName: 'sunset.jpg',
        }),
      }),
    ]);
  });

  it('makes a Rev on the whole screen of a phone in Qortal GO', async () => {
    const restore = phoneInGo(['600px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const view = renderEditor(<RevEditor open onClose={vi.fn()} />);
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);
      view.unmount();
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, false])
      );
    } finally {
      restore();
    }
  });

  it('cancels a question on Android Back in GO, and stays full screen', async () => {
    const restore = phoneInGo(['600px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const onClose = vi.fn();
      const view = renderEditor(<RevEditor open onClose={onClose} />);
      choose(photo());
      await screen.findByRole('button', { name: 'Add text' });
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);

      fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
      expect(screen.getByText('Discard this Rev?')).toBeInTheDocument();

      // Back on the question keeps editing.
      goEndsFullScreen();
      await waitFor(() =>
        expect(screen.queryByText('Discard this Rev?')).toBeNull()
      );
      expect(onClose).not.toHaveBeenCalled();
      // Still open, so the next Back comes to the editor too.
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, true])
      );

      fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
      expect(onClose).toHaveBeenCalled();
      expect(peekRevDraftMock('alice')).toBeNull();
      view.rerender(
        <ThemeProvider theme={createTheme()}>
          <RevEditor open={false} onClose={onClose} />
        </ThemeProvider>
      );
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, true, false])
      );
    } finally {
      restore();
    }
  });

  it('puts an open tool away on Android Back in GO, keeping the Rev', async () => {
    const restore = phoneInGo(['600px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const onClose = vi.fn();
      renderEditor(<RevEditor open onClose={onClose} />);
      choose(photo());
      fireEvent.click(
        await screen.findByRole('button', { name: 'Add a sticker' })
      );
      expect(screen.getByRole('dialog', { name: 'Stickers' })).toBeVisible();

      goEndsFullScreen();
      expect(screen.queryByRole('dialog', { name: 'Stickers' })).toBeNull();
      expect(screen.queryByText('Discard this Rev?')).toBeNull();
      // Still editing, so the next Back comes to the editor too.
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, true])
      );

      // The text tool keeps the words, as its Done does.
      fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
      fireEvent.change(screen.getByLabelText('Rev text'), {
        target: { value: 'Keep me' },
      });
      goEndsFullScreen();
      expect(
        screen.getByRole('button', { name: 'Edit text: Keep me' })
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('Rev text')).toBeNull();
      expect(screen.queryByText('Discard this Rev?')).toBeNull();
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toHaveLength(3)
      );

      // With nothing open, Back closes and keeps the Rev as a draft.
      goEndsFullScreen();
      expect(screen.queryByText('Discard this Rev?')).toBeNull();
      expect(onClose).toHaveBeenCalled();
      expect(peekRevDraftMock('alice')?.revs[0].edit.layers).toEqual([
        expect.objectContaining({ type: 'text', text: 'Keep me' }),
      ]);
      expect(fullScreenRequests(qortalRequest)).toHaveLength(3);
    } finally {
      restore();
    }
  });

  it('closes on Android Back in GO before anything is chosen', () => {
    const restore = phoneInGo(['600px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const onClose = vi.fn();
      renderEditor(<RevEditor open onClose={onClose} />);
      goEndsFullScreen();
      expect(onClose).toHaveBeenCalled();
      expect(screen.queryByText('Discard this Rev?')).toBeNull();
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);
    } finally {
      restore();
    }
  });

  it('closes straight away before anything is chosen', () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('slides away before it closes, and closes once', async () => {
    const motion = holdMotion();
    try {
      const onClose = vi.fn();
      renderEditor(<RevEditor open onClose={onClose} />);
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

      expect(motion.animate).toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      motion.finish();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    } finally {
      motion.restore();
    }
  });

  it('pops in a sticker as it is added, but not one brought back by Undo', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    const sticker = await addMention();
    expect(sticker).toHaveAttribute('data-fresh', 'true');
    // Only for the moment it arrives.
    await waitFor(() => expect(sticker).not.toHaveAttribute('data-fresh'));

    fireEvent.keyDown(sticker, { key: 'Delete' });
    expect(screen.queryByRole('button', { name: 'Mention @bob' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      screen.getByRole('button', { name: 'Mention @bob' })
    ).not.toHaveAttribute('data-fresh');
  });

  it('opens the bin while a sticker is dragged, and drops it in', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    const sticker = await addMention();
    const bin = screen.getByTestId('rev-bin');
    expect(bin).not.toHaveAttribute('data-show');

    fireEvent.pointerDown(sticker, {
      pointerId: 1,
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerMove(sticker, {
      pointerId: 1,
      clientX: 200,
      clientY: 260,
    });
    expect(bin).toHaveAttribute('data-show', 'true');
    expect(screen.queryByTestId('rev-share')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share Rev' })).toBeNull();

    // jsdom draws nothing, so the bin sits in the top left corner.
    fireEvent.pointerMove(sticker, { pointerId: 1, clientX: 4, clientY: 4 });
    expect(bin).toHaveAttribute('data-over', 'true');
    fireEvent.pointerUp(sticker, { pointerId: 1, clientX: 4, clientY: 4 });

    expect(screen.queryByRole('button', { name: 'Mention @bob' })).toBeNull();
    expect(bin).not.toHaveAttribute('data-show');
    expect(
      screen.getByRole('button', { name: 'Share Rev' })
    ).toBeInTheDocument();
  });

  it('lets the Rev like with an emoji instead of the heart', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    const choice = await screen.findByRole('button', {
      name: 'Like button: heart',
    });
    fireEvent.click(choice);
    const picker = screen.getByRole('dialog', { name: 'Like button' });
    // The heart is the default.
    expect(
      within(picker).getByRole('radio', { name: 'Heart' })
    ).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(picker).getByRole('radio', { name: '🔥' }));
    expect(
      screen.getByRole('button', { name: 'Like button: 🔥' })
    ).toHaveTextContent('🔥');

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    expect(sharedRev().likeEmoji).toBe('🔥');
  });

  it('keeps the heart unless another is chosen', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    fireEvent.click(await screen.findByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    expect(sharedRev().likeEmoji).toBeNull();
  });

  it('keeps the editor open and says so when sharing fails', async () => {
    vi.mocked(publishRevBatch).mockRejectedValueOnce(
      new Error('Node is offline')
    );
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo());
    fireEvent.click(await screen.findByTestId('rev-share'));

    // Hub's own words go to the error log, not the toast.
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "This Rev couldn't be posted. Try again."
      )
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('rev-share')).not.toBeDisabled();
    // Nothing is lost: the Rev is still the draft.
    expect(peekRevDraftMock('alice')?.revs).toHaveLength(1);
  });

  it('puts an open tool away with Escape, keeping the Rev', async () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    choose(photo());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a sticker' })
    );
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Stickers' }), {
      key: 'Escape',
    });
    expect(screen.queryByRole('dialog', { name: 'Stickers' })).toBeNull();
    expect(screen.queryByText('Discard this Rev?')).toBeNull();

    // In the text tool, Escape keeps the words, as Done does.
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'Keep me' },
    });
    fireEvent.keyDown(screen.getByLabelText('Rev text'), { key: 'Escape' });
    expect(
      screen.getByRole('button', { name: 'Edit text: Keep me' })
    ).toBeInTheDocument();
    expect(screen.queryByText('Discard this Rev?')).toBeNull();

    // With nothing open, Escape closes and keeps the Rev as a draft.
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByText('Discard this Rev?')).toBeNull();
    expect(onClose).toHaveBeenCalled();
    expect(peekRevDraftMock('alice')?.revs[0].edit.layers).toEqual([
      expect.objectContaining({ text: 'Keep me' }),
    ]);
  });

  it('says when a Rev holds all the captions and stickers it can', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    const addText = await screen.findByRole('button', { name: 'Add text' });
    for (let index = 0; index < REV_MAX_LAYERS; index++) {
      fireEvent.click(addText);
      fireEvent.change(screen.getByLabelText('Rev text'), {
        target: { value: `Line ${index}` },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    }
    expect(screen.getAllByRole('button', { name: /^Edit text/ })).toHaveLength(
      REV_MAX_LAYERS
    );

    const message = `A Rev can hold up to ${REV_MAX_LAYERS} captions and stickers.`;
    fireEvent.click(addText);
    expect(showError).toHaveBeenCalledWith(message);
    expect(screen.queryByLabelText('Rev text')).toBeNull();
    vi.mocked(showError).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    expect(showError).toHaveBeenCalledWith(message);
    expect(screen.queryByRole('dialog', { name: 'Stickers' })).toBeNull();
  });

  it('keeps the Rev when the emoji picker cannot load', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    await addMention();
    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    expect(
      await screen.findByText("The full emoji list couldn't load.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(
      screen.getByRole('button', { name: 'Mention @bob' })
    ).toBeInTheDocument();
  });

  it('still adds a common emoji when the full list cannot load', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(photo());
    await screen.findByRole('button', { name: 'Add text' });
    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    fireEvent.click(await screen.findByRole('button', { name: '🔥' }));
    expect(await screen.findByText('🔥')).toBeInTheDocument();
    expect(screen.queryByText("The full emoji list couldn't load.")).toBeNull();
  });

  it('makes the poster from the video on screen when no still was taken', async () => {
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(new File(['clip'], 'clip.mp4', { type: 'video/mp4' }));
    await screen.findByRole('button', { name: 'Add text' });
    const video = document.querySelector('video')!;
    Object.defineProperty(video, 'readyState', { value: 4 });

    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    expect(vi.mocked(renderRevPoster).mock.lastCall![0]).toBe(video);
    expect(showError).not.toHaveBeenCalled();
  });

  it('silences and holds a video while it posts, and plays it again if posting fails', async () => {
    let fail: (error: Error) => void = () => {};
    vi.mocked(publishRevBatch).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        })
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    choose(new File(['clip'], 'clip.mp4', { type: 'video/mp4' }));
    await screen.findByRole('button', { name: 'Add text' });
    const video = document.querySelector('video')!;
    Object.defineProperty(video, 'readyState', { value: 4 });
    const pause = vi.fn();
    const play = vi.fn(() => Promise.resolve());
    video.pause = pause;
    video.play = play;
    fireEvent.click(screen.getByRole('button', { name: 'Play sound' }));
    expect(video.muted).toBe(false);

    fireEvent.click(screen.getByTestId('rev-share'));
    // Qortal's approval and the upload cover the editor: no sound behind them.
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());
    expect(video.muted).toBe(true);
    expect(pause).toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();

    fail(new Error('User declined request'));
    await waitFor(() => expect(play).toHaveBeenCalled());
    // Declining in Hub was a choice: no toast.
    expect(showError).not.toHaveBeenCalled();
    await waitFor(() => expect(video.muted).toBe(false));
  });
});
