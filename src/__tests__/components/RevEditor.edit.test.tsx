import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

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
    loadImage: vi.fn(async (url: string) => ({ url })),
    captureVideoFrame: vi.fn(
      async () => new Blob(['still'], { type: 'image/jpeg' })
    ),
    renderRevPoster: vi.fn(async () => ({
      blob: new Blob(['poster'], { type: 'image/jpeg' }),
      width: 360,
      height: 640,
    })),
  };
});

vi.mock('../../utils/revDrawing', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/revDrawing')>();
  return {
    ...actual,
    exportDrawing: vi.fn(async () => ({
      blob: new Blob(['ink'], { type: 'image/png' }),
      width: 1080,
      height: 1920,
    })),
  };
});

vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  publishRevBatch: vi.fn(),
  publishRevEdit: vi.fn(),
  fetchRevDocument: vi.fn(),
}));

vi.mock('../../utils/revDrafts', () =>
  import('../../test/revDraftsMock').then((m) => m.revDraftsModuleMock())
);

vi.mock('../../hooks/useRevTray', () => ({
  refreshRevTray: vi.fn(),
}));

vi.mock('../../utils/revReadiness', () => ({
  prepareRev: vi.fn(),
  forgetRev: vi.fn(),
}));

vi.mock('../../hooks/useUserRevArchive', () => ({
  rememberArchivedRevDocument: vi.fn(),
}));

const getMediaInfo = vi.hoisted(() => async () => null);

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ getMediaInfo }),
}));

import { showError, showSuccess, useGlobal, usePublish } from 'qapp-core';
import { RevEditor } from '../../components/revs/RevEditor';
import { rememberArchivedRevDocument } from '../../hooks/useUserRevArchive';
import { qdnArbitraryUrl } from '../../utils/qdnAttachments';
import type { RevDocument } from '../../utils/revLayers';
import { renderRevPoster } from '../../utils/revMedia';
import {
  fetchRevDocument,
  publishRevBatch,
  publishRevEdit,
  type RevRow,
} from '../../utils/revQdn';
import { forgetRev, prepareRev } from '../../utils/revReadiness';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { peekRevDraftMock, resetRevDraftsMock } from '../../test/revDraftsMock';
import { renderEditor } from '../../test/revEditor';

const row: RevRow = {
  name: 'alice',
  identifier: 'r1',
  created: 1_700_000_000_000,
  type: 'image',
  batchId: 'set1',
  batchIndex: 1,
};

const published: RevDocument = {
  version: 1,
  name: 'alice',
  createdAt: row.created,
  media: {
    type: 'image',
    service: 'IMAGE',
    identifier: 'r1_m',
    mimeType: 'image/webp',
    width: 1080,
    height: 1920,
  },
  poster: { service: 'IMAGE', identifier: 'r1_p', width: 360, height: 640 },
  frame: {
    background: 'blur',
    media: { x: 540, y: 960, scale: 1, rotation: 0 },
  },
  drawing: { service: 'IMAGE', identifier: 'r1_d', width: 1080, height: 1920 },
  durationMs: 6000,
  layers: [
    {
      id: 'caption',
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
      size: 72,
    },
    {
      id: 'pic',
      type: 'image',
      identifier: 'r1_i0',
      width: 800,
      height: 600,
      z: 2,
      x: 540,
      y: 1200,
      scale: 0.7,
      rotation: 0,
    },
  ],
  mentions: [],
  likeEmoji: '🔥',
};

async function openEditing(onClose = vi.fn(), document = published) {
  renderEditor(
    <RevEditor open onClose={onClose} editing={{ row, document }} />
  );
  await screen.findByRole('button', { name: 'Add a sticker' });
  return onClose;
}

describe('RevEditor editing a published Rev', () => {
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
    vi.mocked(prepareRev).mockResolvedValue({ row, document: published });
    vi.mocked(publishRevEdit).mockImplementation(async ({ item }) => ({
      ...item.original,
      frame: item.frame,
      layers: item.layers,
    }));
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('opens it as it was posted, from QDN, and saves it over itself', async () => {
    const onClose = await openEditing();
    expect(screen.getByTestId('rev-editor')).toHaveAttribute(
      'aria-label',
      'Edit Rev'
    );
    // Every file is on this node before it opens.
    expect(prepareRev).toHaveBeenCalledWith(row, { urgent: true });
    expect(
      screen.getByRole('button', { name: 'Edit text: Hello' })
    ).toBeInTheDocument();
    expect(
      screen
        .getByRole('button', { name: 'Photo' })
        .querySelector('[data-rev-photo] img')
    ).toHaveAttribute('src', expect.stringContaining('/IMAGE/alice/r1_i0'));
    expect(
      screen.getByRole('button', { name: 'Like button: 🔥' })
    ).toBeInTheDocument();
    // One Rev only: no strip to add more, nor a draft to throw away.
    expect(screen.queryByRole('button', { name: 'Discard draft' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Change background' }));
    fireEvent.click(screen.getByTestId('rev-share'));

    await waitFor(() => expect(publishRevEdit).toHaveBeenCalledTimes(1));
    const [{ userName, item }] = vi.mocked(publishRevEdit).mock.calls[0];
    expect(userName).toBe('alice');
    expect(item.original).toBe(published);
    expect(item.identifier).toBe('r1');
    expect(item.place).toEqual({ batchId: 'set1', batchIndex: 1 });
    expect(item.layers).toEqual(published.layers);
    expect(item.frame.background).not.toBe(published.frame.background);
    expect(item.photos).toEqual([]);
    expect(item.likeEmoji).toBe('🔥');
    // Not drawn on: the published drawing stays.
    expect('drawing' in item).toBe(false);
    // Shared before photos held what covers them: its photo sticker and
    // drawing are drawn into its picture now, which goes up again.
    expect(await (item.media!.file as Blob).text()).toBe('baked');
    expect(item.baked).toEqual({ layers: ['pic'], drawing: true });
    // The poster is drawn again with the published drawing under it.
    expect(vi.mocked(renderRevPoster).mock.lastCall?.[5]).toEqual({
      url: expect.stringContaining('/IMAGE/alice/r1_d'),
    });
    expect(publishRevBatch).not.toHaveBeenCalled();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(showSuccess).toHaveBeenCalledWith('Rev updated');
    expect(rememberArchivedRevDocument).toHaveBeenCalledWith(
      row,
      expect.objectContaining({ frame: item.frame })
    );
    expect(forgetRev).toHaveBeenCalledWith('r1');
    expect(prepareRev).toHaveBeenLastCalledWith(row, { soon: true });
    // Its poster loads again wherever it is shown.
    expect(qdnArbitraryUrl('alice', 'IMAGE', 'r1_p')).toMatch(/[?&]v=\d+/);
    // The draft on this device is never touched.
    expect(peekRevDraftMock('alice')).toBeNull();
  });

  it('leaves the picture alone when what covers it is in it already', async () => {
    const baked: RevDocument = {
      ...published,
      baked: { layers: ['pic'], drawing: true },
    };
    vi.mocked(prepareRev).mockResolvedValue({ row, document: baked });
    await openEditing(vi.fn(), baked);
    fireEvent.click(screen.getByRole('button', { name: 'Change background' }));
    fireEvent.click(screen.getByTestId('rev-share'));
    await waitFor(() => expect(publishRevEdit).toHaveBeenCalledTimes(1));
    const [{ item }] = vi.mocked(publishRevEdit).mock.calls[0];
    expect(item.media).toBeUndefined();
    expect(item.baked).toEqual({ layers: ['pic'], drawing: true });
  });

  it('closes at once when nothing changed', async () => {
    const untouched = await openEditing();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(untouched).toHaveBeenCalled();
    expect(screen.queryByText('Discard your changes?')).toBeNull();
  });

  it('asks before closing away changes', async () => {
    const onClose = await openEditing();
    fireEvent.click(screen.getByRole('button', { name: 'Change background' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(
      await screen.findByText('Discard your changes?')
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(publishRevEdit).not.toHaveBeenCalled();

    // Undo back to how it opened counts as no change.
    const second = vi.fn();
    renderEditor(
      <RevEditor open onClose={second} editing={{ row, document: published }} />
    );
    const changeBackground = await screen.findAllByRole('button', {
      name: 'Change background',
    });
    fireEvent.click(changeBackground[changeBackground.length - 1]);
    const undo = screen.getAllByRole('button', { name: 'Undo' });
    fireEvent.click(undo[undo.length - 1]);
    const close = screen.getAllByRole('button', { name: 'Close' });
    fireEvent.click(close[close.length - 1]);
    expect(second).toHaveBeenCalled();
  });

  it('says so and closes when the Rev cannot be fetched', async () => {
    vi.mocked(prepareRev).mockResolvedValue(null);
    const onClose = vi.fn();
    renderEditor(
      <RevEditor
        open
        onClose={onClose}
        editing={{ row, document: published }}
      />
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(showError).toHaveBeenCalledWith(
      "This Rev's files couldn't be fetched, so it can't be edited right now. Try again later, or delete it."
    );
  });

  it('says it can only be deleted when no node has its document', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(null);
    const onClose = vi.fn();
    renderEditor(<RevEditor open onClose={onClose} editing={{ row }} />);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetchRevDocument).toHaveBeenCalledWith('alice', 'r1');
    expect(prepareRev).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith(
      "This Rev's files aren't on QDN any more, so it can't be edited. You can still delete it."
    );
  });
});
