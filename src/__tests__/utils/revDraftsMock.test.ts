import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as realRevDrafts from '../../utils/revDrafts';
import type { RevDraft, RevDraftItem } from '../../utils/revDrafts';
import {
  failNextRevDraftFile,
  failNextRevDraftLoad,
  holdRevDraftFiles,
  peekRevDraftMock,
  peekRevDraftPhotosMock,
  resetRevDraftsMock,
  revDraftsModuleMock,
  seedRevDraftMock,
  setRevDraftsSupportedMock,
} from '../../test/revDraftsMock';

function item(id: string): RevDraftItem {
  return {
    id,
    media: {
      type: 'image',
      mimeType: 'image/jpeg',
      width: 1080,
      height: 1920,
      fileName: `${id}.jpg`,
      size: 4,
    },
    edit: {
      frame: {
        background: 'blur',
        media: { x: 540, y: 960, scale: 1, rotation: 0 },
      },
      layers: [],
      strokes: [],
    },
    likeEmoji: null,
  };
}

const draftOf = (revs: RevDraftItem[], active = 0): RevDraft => ({
  name: 'alice',
  revs,
  active,
  updatedAt: 1000,
});

const filesOf = (id: string) => ({
  file: new File(['data'], `${id}.jpg`, { type: 'image/jpeg' }),
  still: null,
});

describe('revDraftsMock', () => {
  const mock = revDraftsModuleMock();

  /** A load that read the draft, whether or not it found one. */
  async function readDraft(name: string) {
    const result = await mock.loadRevDraft(name);
    if (result && 'error' in result) {
      throw new Error(`The draft couldn't be read: ${result.error}`);
    }
    return result;
  }

  beforeEach(() => {
    resetRevDraftsMock();
  });

  it('stands in for every export of the real module', () => {
    expect(Object.keys(mock).sort()).toEqual(Object.keys(realRevDrafts).sort());
  });

  it('restores a seeded draft with its files, leaving out Revs without them', async () => {
    const a = filesOf('a');
    seedRevDraftMock(draftOf([item('a'), item('b'), item('c')], 2), {
      a,
      c: filesOf('c'),
    });
    const loaded = await readDraft('alice');
    expect(loaded?.missing).toBe(1);
    expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual(['a', 'c']);
    expect(loaded?.draft.active).toBe(1);
    // A copy, as the real store gives back, not the File that was kept.
    const restored = loaded?.files.get('a');
    expect(restored?.file).not.toBe(a.file);
    expect(restored?.file.name).toBe('a.jpg');
    expect(restored?.file.type).toBe('image/jpeg');
    expect(restored?.file.size).toBe(a.file.size);
    expect(peekRevDraftMock('alice')?.revs).toHaveLength(2);
    expect(await readDraft('bob')).toBeNull();
  });

  it('restores edits the way the real store does', async () => {
    const stroke = {
      brush: 'pen' as const,
      color: '#ff0000',
      size: 22,
      points: [1, 2, 3, 4],
    };
    const text = {
      type: 'text' as const,
      x: 540,
      y: 400,
      scale: 1,
      rotation: 0,
      text: 'Hi',
      style: 'classic' as const,
      color: '#ffffff',
      background: 'none' as const,
      backgroundColor: '#000000',
      align: 'center' as const,
      size: 64,
    };
    const rev = item('a');
    // The file's own size wins, as in the real store.
    rev.media.size = 999;
    rev.edit = {
      ...rev.edit,
      layers: [
        { ...text, id: 'top', z: 2 },
        { ...text, id: 'bottom', z: 1 },
      ],
      strokes: [stroke, { ...stroke, points: [1, 2, 3] }],
    };
    seedRevDraftMock(draftOf([rev]), { a: filesOf('a') });

    const [restored] = (await readDraft('alice'))!.draft.revs;
    expect(restored.edit.layers.map((layer) => layer.id)).toEqual([
      'bottom',
      'top',
    ]);
    expect(restored.edit.strokes).toEqual([stroke]);
    expect(restored.media.size).toBe(4);
  });

  it('leaves a draft it couldn’t read alone until a load reads it', async () => {
    seedRevDraftMock(draftOf([item('a')]), { a: filesOf('a') });
    failNextRevDraftLoad('unreadable');
    expect(await mock.loadRevDraft('alice')).toEqual({ error: 'unreadable' });
    expect(await mock.saveRevDraft(draftOf([item('b')]))).toBe(false);
    expect(await mock.putRevDraftFiles('alice', 'b', filesOf('b'))).toBe(
      'failed'
    );
    await mock.clearRevDraft('alice');
    expect(peekRevDraftMock('alice')?.revs.map((rev) => rev.id)).toEqual(['a']);

    expect((await readDraft('alice'))?.draft.revs).toHaveLength(1);
    expect(await mock.saveRevDraft(draftOf([item('a'), item('b')]))).toBe(true);
  });

  it('holds file writes while told to, as a big video takes a while', async () => {
    const release = holdRevDraftFiles();
    const putting = mock.putRevDraftFiles('alice', 'a', filesOf('a'));
    await mock.saveRevDraft(draftOf([item('a')]));
    const loading = readDraft('alice');
    release();
    expect(await putting).toBe('saved');
    // The load waited for it, so the Rev isn't counted as missing.
    expect((await loading)?.missing).toBe(0);

    const releaseAgain = holdRevDraftFiles();
    const cleared = mock.putRevDraftFiles('alice', 'b', filesOf('b'));
    await mock.clearRevDraft('alice');
    releaseAgain();
    expect(await cleared).toBe('failed');
  });

  it('saves at once from an autosave, and reports it', async () => {
    const onResult = vi.fn();
    const autosave = mock.createRevDraftAutosave('alice', { onResult });
    autosave.schedule(draftOf([item('a')]));
    expect(peekRevDraftMock('alice')?.revs.map((rev) => rev.id)).toEqual(['a']);
    await autosave.flush();
    expect(onResult).toHaveBeenCalledWith(true);
  });

  it('keeps files until cleared, and fails a file when told to', async () => {
    expect(await mock.putRevDraftFiles('alice', 'a', filesOf('a'))).toBe(
      'saved'
    );
    failNextRevDraftFile('quota');
    expect(await mock.putRevDraftFiles('alice', 'b', filesOf('b'))).toBe(
      'quota'
    );
    await mock.saveRevDraft(draftOf([item('a'), item('b')]));
    expect((await readDraft('alice'))?.missing).toBe(1);

    await mock.clearRevDraft('alice');
    expect(peekRevDraftMock('alice')).toBeNull();
    await mock.saveRevDraft(draftOf([item('a')]));
    expect((await readDraft('alice'))?.draft.revs).toEqual([]);
  });

  it('drops only the record when a draft is emptied, as the real module does', async () => {
    await mock.putRevDraftFiles('alice', 'a', filesOf('a'));
    await mock.saveRevDraft(draftOf([item('a')]));
    expect(await mock.saveRevDraft(draftOf([]))).toBe(true);
    expect(peekRevDraftMock('alice')).toBeNull();
    expect(mock.getRevDraftSummary('alice')).toBeNull();

    // Its file is still there for a Rev that comes back.
    await mock.saveRevDraft(draftOf([item('a')]));
    expect((await readDraft('alice'))?.missing).toBe(0);
  });

  it('tells listeners about summaries like the real module', async () => {
    const listener = vi.fn();
    const unsubscribe = mock.subscribeRevDraftSummaries(listener);
    expect(mock.getRevDraftSummary('alice')).toBeUndefined();
    expect(await mock.loadRevDraftSummary('alice')).toBeNull();
    await mock.saveRevDraft(draftOf([item('a'), item('b')]));
    expect(listener).toHaveBeenCalled();
    expect(mock.getRevDraftSummary('alice')).toEqual({
      count: 2,
      updatedAt: 1000,
    });
    await mock.clearRevDraft('alice');
    expect(mock.getRevDraftSummary('alice')).toBeNull();
    unsubscribe();
  });

  it('acts like a device without IndexedDB when drafts are off', async () => {
    setRevDraftsSupportedMock(false);
    expect(mock.revDraftsSupported()).toBe(false);
    expect(await mock.saveRevDraft(draftOf([item('a')]))).toBe(false);
    expect(await mock.putRevDraftFiles('alice', 'a', filesOf('a'))).toBe(
      'failed'
    );
    expect(await readDraft('alice')).toBeNull();
    resetRevDraftsMock();
    expect(mock.revDraftsSupported()).toBe(true);
  });

  describe('photo layers', () => {
    const photoLayer = (id: string) => ({
      id,
      type: 'image' as const,
      identifier: '',
      width: 1080,
      height: 720,
      z: 1,
      x: 540,
      y: 960,
      scale: 0.7,
      rotation: 0,
    });
    const picture = (id: string) =>
      new File([`picture ${id}`], `${id}.webp`, { type: 'image/webp' });
    const withPhotos = (id: string, layers: string[]): RevDraftItem => ({
      ...item(id),
      edit: { ...item(id).edit, layers: layers.map(photoLayer) },
    });

    it('keeps a photo’s picture and brings it back as a copy', async () => {
      await mock.putRevDraftFiles('alice', 'a', filesOf('a'));
      const kept = picture('p');
      expect(await mock.putRevDraftPhoto('alice', 'a', 'p', kept)).toBe(
        'saved'
      );
      await mock.saveRevDraft(draftOf([withPhotos('a', ['p'])]));
      expect([...peekRevDraftPhotosMock('alice', 'a').keys()]).toEqual(['p']);

      const loaded = await readDraft('alice');
      const restored = loaded?.files.get('a')?.photos?.get('p');
      expect(restored).not.toBe(kept);
      expect(restored?.type).toBe('image/webp');
      expect(loaded?.missingPhotos).toBe(0);
      expect(loaded?.draft.revs[0].edit.layers).toEqual([photoLayer('p')]);
    });

    it('seeds photos with a draft', async () => {
      seedRevDraftMock(draftOf([withPhotos('a', ['p'])]), {
        a: { ...filesOf('a'), photos: new Map([['p', picture('p')]]) },
      });
      expect((await readDraft('alice'))?.files.get('a')?.photos?.has('p')).toBe(
        true
      );
    });

    it('leaves off and counts a photo without its picture, and mends the draft', async () => {
      seedRevDraftMock(draftOf([withPhotos('a', ['p', 'q'])]), {
        a: { ...filesOf('a'), photos: new Map([['p', picture('p')]]) },
      });
      const loaded = await readDraft('alice');
      expect(loaded?.missingPhotos).toBe(1);
      expect(
        loaded?.draft.revs[0].edit.layers.map((layer) => layer.id)
      ).toEqual(['p']);
      expect(peekRevDraftMock('alice')?.revs[0].edit.layers).toHaveLength(1);
    });

    it('drops a Rev’s pictures with it, and refuses late ones', async () => {
      await mock.putRevDraftPhoto('alice', 'a', 'p', picture('p'));
      await mock.putRevDraftPhoto('alice', 'ab', 'p', picture('p'));
      await mock.deleteRevDraftFiles('alice', 'a');
      expect(peekRevDraftPhotosMock('alice', 'a').size).toBe(0);
      expect(peekRevDraftPhotosMock('alice', 'ab').size).toBe(1);
      expect(await mock.putRevDraftPhoto('alice', 'a', 'q', picture('q'))).toBe(
        'failed'
      );
      expect(await mock.putRevDraftPhoto('alice', 'ab', '', picture('q'))).toBe(
        'failed'
      );
      await mock.clearRevDraft('alice');
      expect(peekRevDraftPhotosMock('alice', 'ab').size).toBe(0);
    });
  });
});
