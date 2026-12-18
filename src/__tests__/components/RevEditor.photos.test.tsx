import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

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
    // A wide photo, made smaller: 1080 × 540.
    prepareRevPhoto: vi.fn(async (file: File) => ({
      blob: new Blob([`small ${file.name}`], { type: 'image/webp' }),
      mimeType: 'image/webp',
      width: 1080,
      height: 540,
    })),
    loadImage: vi.fn(async (url: string) => ({ url })),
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

import { showError, useGlobal, usePublish } from 'qapp-core';
import { RevEditor } from '../../components/revs/RevEditor';
import { publishRevBatch } from '../../utils/revQdn';
import { prepareRevPhoto, renderRevPoster } from '../../utils/revMedia';
import { REV_MAX_PHOTO_LAYERS } from '../../constants/revs';
import type { RevImageLayer, RevLayer } from '../../utils/revLayers';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { FriendlyError } from '../../utils/friendlyError';
import {
  failNextRevDraftFile,
  peekRevDraftMock,
  peekRevDraftPhotosMock,
  resetRevDraftsMock,
  seedRevDraftMock,
} from '../../test/revDraftsMock';
import { choose, draftRev, photo, renderEditor } from '../../test/revEditor';

/** The photo layers of the draft's first Rev, in paint order. */
function draftLayers(): RevLayer[] {
  return peekRevDraftMock('alice')?.revs[0]?.edit.layers ?? [];
}

/** Opens the editor on one picked photo. */
async function openOnPhoto() {
  renderEditor(<RevEditor open onClose={vi.fn()} />);
  await screen.findByText('Choose a photo or video');
  choose(photo());
  await screen.findByRole('button', { name: 'Add a sticker' });
}

/** Adds a photo on top through the sticker picker. */
async function addPhoto(name = 'cat.png') {
  fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
  const input = screen.getByTestId<HTMLInputElement>('rev-photo-input');
  const click = vi.spyOn(input, 'click');
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Stickers' })).getByRole(
      'button',
      { name: 'Photo' }
    )
  );
  expect(click).toHaveBeenCalledTimes(1);
  click.mockRestore();
  const before = screen.queryAllByRole('button', { name: 'Photo' }).length;
  fireEvent.change(input, {
    target: { files: [new File(['big'], name, { type: 'image/png' })] },
  });
  await waitFor(() =>
    expect(screen.getAllByRole('button', { name: 'Photo' })).toHaveLength(
      before + 1
    )
  );
}

function tap(element: HTMLElement) {
  fireEvent.pointerDown(element, { pointerId: 1, clientX: 1, clientY: 1 });
  fireEvent.pointerUp(element, { pointerId: 1, clientX: 1, clientY: 1 });
}

/** The one Rev the last Share posted. */
function sharedRev() {
  const [params] = vi.mocked(publishRevBatch).mock.lastCall!;
  expect(params.items).toHaveLength(1);
  return params.items[0];
}

describe('RevEditor photos on top', () => {
  const publishMultipleResources = vi.fn();
  let urls = 0;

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

  it('adds a picked photo in the middle, on top, about 60% of the stage wide', async () => {
    await openOnPhoto();
    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mention' }));
    fireEvent.click(screen.getByRole('button', { name: '@bob' }));
    await addPhoto('cat.png');

    expect(prepareRevPhoto).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'cat.png' })
    );
    const layers = draftLayers();
    expect(layers.map((layer) => layer.type)).toEqual(['mention', 'image']);
    const added = layers[1] as RevImageLayer;
    expect(added).toMatchObject({
      type: 'image',
      identifier: '',
      width: 1080,
      height: 540,
      x: 540,
      y: 960,
      rotation: 0,
    });
    expect(added.z).toBeGreaterThan(layers[0].z);
    // 900 px wide at scale 1, so 0.72 makes it 648: 60% of 1080.
    expect(added.scale).toBeCloseTo(0.72);
    const picture = screen
      .getByRole('button', { name: 'Photo' })
      .querySelector('[data-rev-photo] img');
    expect(picture).toHaveAttribute('src', expect.stringMatching(/^blob:/));
  });

  it('turns away a file that isn’t a photo, or one that can’t be read', async () => {
    await openOnPhoto();
    const input = screen.getByTestId('rev-photo-input');
    fireEvent.change(input, {
      target: {
        files: [new File(['gif'], 'funny.gif', { type: 'image/gif' })],
      },
    });
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Choose a photo (JPEG, PNG, or WebP).'
      )
    );
    vi.mocked(prepareRevPhoto).mockRejectedValueOnce(
      new FriendlyError("This photo couldn't be read. Try another photo.")
    );
    fireEvent.change(input, {
      target: { files: [new File(['?'], 'odd.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "This photo couldn't be read. Try another photo."
      )
    );
    expect(draftLayers()).toEqual([]);
  });

  it(`holds up to ${REV_MAX_PHOTO_LAYERS} photos and says so after`, async () => {
    await openOnPhoto();
    for (let count = 0; count < REV_MAX_PHOTO_LAYERS; count += 1) {
      await addPhoto(`p${count}.png`);
    }
    vi.mocked(showError).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Add a sticker' }));
    const click = vi.spyOn(screen.getByTestId('rev-photo-input'), 'click');
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Stickers' })).getByRole(
        'button',
        { name: 'Photo' }
      )
    );
    expect(click).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith(
      `A Rev can hold up to ${REV_MAX_PHOTO_LAYERS} photos on top. Take one off to add another.`
    );
    expect(draftLayers()).toHaveLength(REV_MAX_PHOTO_LAYERS);
  });

  it('sends a photo to the back, to the front, or behind the main photo', async () => {
    await openOnPhoto();
    await addPhoto('cat.png');
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'Over it' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('button', { name: 'Edit text: Over it' });
    const order = () => draftLayers().map((layer) => layer.type);
    expect(order()).toEqual(['image', 'text']);

    const sheet = () => screen.getByRole('dialog', { name: 'Photo' });
    const choice = (name: string) =>
      within(sheet()).getByRole('button', { name });
    tap(screen.getByRole('button', { name: 'Photo' }));
    // Under the caption already, so at the back.
    expect(choice('To back')).toHaveAttribute('aria-pressed', 'true');
    expect(choice('To front')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(choice('To front'));
    expect(screen.queryByRole('dialog', { name: 'Photo' })).toBeNull();
    expect(order()).toEqual(['text', 'image']);
    // Drawn on top on the stage too.
    const stage = document.querySelector('[data-rev-stage]')!;
    const boxes = Array.from(
      stage.querySelectorAll<HTMLElement>('[data-rev-layer]')
    );
    expect(boxes[boxes.length - 1]).toContainElement(
      stage.querySelector('[data-rev-photo]') as HTMLElement
    );

    tap(screen.getByRole('button', { name: 'Photo' }));
    expect(choice('To front')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(choice('To back'));
    expect(order()).toEqual(['image', 'text']);
    expect(draftLayers()[0]).not.toHaveProperty('behind', true);

    tap(screen.getByRole('button', { name: 'Photo' }));
    fireEvent.click(choice('Behind main photo'));
    expect(draftLayers()[0]).toMatchObject({ type: 'image', behind: true });
    // Under the main photo, which now takes drags where it covers it.
    const media = stage.querySelector<HTMLElement>('[data-rev-media]')!;
    expect(media.previousElementSibling).toHaveAttribute('data-rev-layer');
    expect(media.style.pointerEvents).toBe('auto');

    // Enter opens the same choices, for a photo hidden behind.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Photo' }), {
      key: 'Enter',
    });
    expect(choice('Behind main photo')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(choice('To front'));
    expect(draftLayers()[1]).toMatchObject({ type: 'image' });
    expect(draftLayers()[1]).not.toHaveProperty('behind', true);

    // Each move is one undo step.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(draftLayers()[0]).toMatchObject({ type: 'image', behind: true });
  });

  it('adds no Undo step for the place a photo is in already', async () => {
    await openOnPhoto();
    await addPhoto('cat.png');
    tap(screen.getByRole('button', { name: 'Photo' }));
    const front = within(
      screen.getByRole('dialog', { name: 'Photo' })
    ).getByRole('button', { name: 'To front' });
    expect(front).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(front);
    expect(screen.queryByRole('dialog', { name: 'Photo' })).toBeNull();
    // The one Undo takes the photo off, rather than doing nothing visible.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(draftLayers()).toEqual([]));
  });

  it('takes a photo off from its choices, and Undo brings it back with its picture', async () => {
    await openOnPhoto();
    await addPhoto('cat.png');
    tap(screen.getByRole('button', { name: 'Photo' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Photo' })).getByRole(
        'button',
        { name: 'Remove' }
      )
    );
    await waitFor(() => expect(draftLayers()).toEqual([]));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    const back = await screen.findByRole('button', { name: 'Photo' });
    expect(back.querySelector('[data-rev-photo] img')).toHaveAttribute(
      'src',
      expect.stringMatching(/^blob:/)
    );
  });

  it('shares each photo with its Rev and draws it on the poster', async () => {
    await openOnPhoto();
    await addPhoto('cat.png');
    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevBatch).toHaveBeenCalled());

    const item = sharedRev();
    const [layer] = item.layers as RevImageLayer[];
    expect(layer).toMatchObject({ type: 'image', identifier: '' });
    expect(item.photos).toEqual([
      { layerId: layer.id, file: expect.any(File), width: 1080, height: 540 },
    ]);
    const file = item.photos![0].file as File;
    expect(file.type).toBe('image/webp');
    expect(await file.text()).toBe('small cat.png');
    const posterPhotos = vi.mocked(renderRevPoster).mock.lastCall![4];
    expect(posterPhotos).toEqual([
      { layer, source: { url: expect.stringMatching(/^blob:/) } },
    ]);
    // The photo stuck over it is drawn into the Rev's own picture.
    expect(await (item.media.file as Blob).text()).toBe('baked');
    expect(item.baked).toEqual({ layers: [layer.id] });
  });

  it('keeps each photo with the draft, and brings it back', async () => {
    await openOnPhoto();
    await addPhoto('cat.png');
    const revId = peekRevDraftMock('alice')!.revs[0].id;
    const [layer] = draftLayers();
    await waitFor(() =>
      expect([...peekRevDraftPhotosMock('alice', revId).keys()]).toEqual([
        layer.id,
      ])
    );
    expect(
      await peekRevDraftPhotosMock('alice', revId).get(layer.id)!.text()
    ).toBe('small cat.png');
  });

  it('opens a draft with its photos, and says when one is gone', async () => {
    const photoLayer = (id: string): RevImageLayer => ({
      id,
      type: 'image',
      identifier: '',
      width: 800,
      height: 600,
      z: 1,
      x: 400,
      y: 500,
      scale: 1,
      rotation: 0,
    });
    const rev = draftRev('r1');
    rev.edit = {
      ...rev.edit,
      layers: [photoLayer('kept'), photoLayer('gone')],
    };
    seedRevDraftMock(
      { name: 'alice', revs: [rev], active: 0, updatedAt: 1 },
      {
        r1: {
          file: photo('one.jpg'),
          still: null,
          photos: new Map([
            ['kept', new File(['k'], 'k.webp', { type: 'image/webp' })],
          ]),
        },
      }
    );
    renderEditor(<RevEditor open onClose={vi.fn()} />);
    const shown = await screen.findByRole('button', { name: 'Photo' });
    expect(shown.querySelector('[data-rev-photo] img')).toHaveAttribute(
      'src',
      expect.stringMatching(/^blob:/)
    );
    expect(screen.getAllByRole('button', { name: 'Photo' })).toHaveLength(1);
    expect(showError).toHaveBeenCalledWith(
      "1 photo on your Revs couldn't be opened on this device."
    );
  });

  it('says once when a photo can’t be kept with the draft', async () => {
    await openOnPhoto();
    vi.mocked(showError).mockClear();
    failNextRevDraftFile('quota');
    await addPhoto('cat.png');
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "There isn't room on this device to keep this photo with your draft. Share the Rev before you close the editor."
      )
    );
  });

  it('asks before closing when a photo couldn’t be kept with the draft', async () => {
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} />);
    await screen.findByText('Choose a photo or video');
    choose(photo());
    await screen.findByRole('button', { name: 'Add a sticker' });
    // The main photo is kept.
    await waitFor(() =>
      expect(peekRevDraftMock('alice')?.revs).toHaveLength(1)
    );
    failNextRevDraftFile('quota');
    await addPhoto('cat.png');
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "There isn't room on this device to keep this photo with your draft. Share the Rev before you close the editor."
      )
    );

    fireEvent.click(screen.getByLabelText('Close'));
    expect(await screen.findByText('Discard this Rev?')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByText('Discard this Rev?')).toBeNull()
    );

    // Taken off, the photo isn't lost any more: closing doesn't ask.
    tap(screen.getByRole('button', { name: 'Photo' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Photo' })).getByRole(
        'button',
        { name: 'Remove' }
      )
    );
    await waitFor(() => expect(draftLayers()).toEqual([]));
    fireEvent.click(screen.getByLabelText('Close'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('warns about a photo that can’t be kept after warning about the Rev', async () => {
    vi.mocked(showError).mockClear();
    failNextRevDraftFile('failed');
    await openOnPhoto();
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "This Rev couldn't be kept as a draft on this device. Share it before you close the editor."
      )
    );
    failNextRevDraftFile('failed');
    await addPhoto('cat.png');
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "This photo couldn't be kept with your draft on this device. Share the Rev before you close the editor."
      )
    );
  });
});
