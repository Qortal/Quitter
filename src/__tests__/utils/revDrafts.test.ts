import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBDatabase } from 'fake-indexeddb';

vi.mock('../../utils/hubLocation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/hubLocation')>()),
  currentQortalAppName: vi.fn(() => 'Torq'),
}));

import { currentQortalAppName } from '../../utils/hubLocation';
import {
  REV_DRAFT_SAVE_DELAY_MS,
  clearRevDraft,
  createRevDraftAutosave,
  deleteRevDraftFiles,
  getRevDraftSummary,
  loadRevDraft,
  loadRevDraftSummary,
  newRevDraftId,
  putRevDraftFiles,
  putRevDraftPhoto,
  resetRevDraftsForTests,
  revDraftsSupported,
  saveRevDraft,
  subscribeRevDraftSummaries,
  type RevDraft,
  type RevDraftItem,
} from '../../utils/revDrafts';
import type { RevImageLayer, RevTextLayer } from '../../utils/revLayers';

// Node's own Blob and File (the app's types leave out Node's modules).
const { Blob: NodeBlob, File: NodeFile } = (
  globalThis as unknown as {
    process: {
      getBuiltinModule(id: 'node:buffer'): {
        Blob: typeof Blob;
        File: typeof File;
      };
    };
  }
).process.getBuiltinModule('node:buffer');

const DB_NAME = 'torq-rev-drafts';
const MIB = 1024 * 1024;

const caption: RevTextLayer = {
  id: 'caption',
  type: 'text',
  z: 1,
  x: 540,
  y: 400,
  scale: 1.5,
  rotation: 12,
  text: 'Hello @bob',
  style: 'neon',
  color: '#ff00aa',
  background: 'solid',
  backgroundColor: '#000000',
  align: 'left',
  size: 90,
};

const stroke = {
  brush: 'marker' as const,
  color: '#00ff00',
  size: 30,
  points: [10, 20, 30.5, 40.5],
};

const frame = {
  background: '#123456',
  media: { x: 500, y: 900, scale: 1.4, rotation: -8 },
};

function photoFiles(id: string) {
  return {
    file: new File([`photo ${id}`], `${id}.jpg`, { type: 'image/jpeg' }),
    still: null,
  };
}

function photo(id: string, extra: Partial<RevDraftItem> = {}): RevDraftItem {
  return {
    id,
    media: {
      type: 'image',
      mimeType: 'image/jpeg',
      width: 1080,
      height: 1920,
      fileName: `${id}.jpg`,
      size: `photo ${id}`.length,
    },
    edit: { frame, layers: [caption], strokes: [stroke] },
    likeEmoji: '🔥',
    ...extra,
  };
}

function draftOf(
  name: string,
  revs: RevDraftItem[],
  extra: Partial<RevDraft> = {}
): RevDraft {
  return { name, revs, active: 0, updatedAt: 1000, ...extra };
}

/**
 * One request straight to the drafts database, which the module has made
 * by then (see beforeEach).
 */
function withRawStore<T>(
  store: 'drafts' | 'files',
  mode: IDBTransactionMode,
  run: (objects: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME);
    open.onsuccess = () => {
      const db = open.result;
      const settle = (done: () => void) => {
        db.close();
        done();
      };
      try {
        const request = run(db.transaction(store, mode).objectStore(store));
        request.onsuccess = () => settle(() => resolve(request.result));
        request.onerror = () => settle(() => reject(request.error));
      } catch (error) {
        settle(() => reject(error));
      }
    };
    open.onerror = () => reject(open.error);
  });
}

const draftKey = (name: string, app = 'torq') => `${app}\u001f${name}`;

/** A load that read the store, whether or not it found a draft. */
async function readDraft(name: string) {
  const result = await loadRevDraft(name);
  if (result && 'error' in result) {
    throw new Error(`The draft couldn't be read: ${result.error}`);
  }
  return result;
}

describe('revDrafts', () => {
  beforeEach(async () => {
    // jsdom's Blob doesn't survive IndexedDB's copy; Node's does, losing
    // only a File's name, as some browsers do.
    vi.stubGlobal('Blob', NodeBlob);
    vi.stubGlobal('File', NodeFile);
    vi.mocked(currentQortalAppName).mockReturnValue('Torq');
    await resetRevDraftsForTests();
    // Opens (and so makes) the database, as the app's first read does.
    await loadRevDraftSummary('someone');
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await resetRevDraftsForTests();
  });

  it('brings a draft back exactly: order, edits, like emoji, and files', async () => {
    const video = new File(['moving pictures'], 'clip.mp4', {
      type: 'video/mp4',
    });
    const still = new Blob(['a still'], { type: 'image/jpeg' });
    expect(await putRevDraftFiles('alice', 'r1', photoFiles('r1'))).toBe(
      'saved'
    );
    expect(await putRevDraftFiles('alice', 'r2', { file: video, still })).toBe(
      'saved'
    );
    const draft = draftOf(
      'alice',
      [
        photo('r2', {
          media: {
            type: 'video',
            mimeType: 'video/mp4',
            width: 720,
            height: 1280,
            durationMs: 42_000,
            fileName: 'clip.mp4',
            size: video.size,
          },
          likeEmoji: null,
          identifier: 'app-rev-root-uid1',
        }),
        photo('r1', { identifier: 'app-rev-root-uid2' }),
      ],
      { active: 1, batchId: 'mgd3k2x1', updatedAt: 5000 }
    );
    expect(await saveRevDraft(draft)).toBe(true);

    const loaded = await readDraft('alice');
    expect(loaded?.missing).toBe(0);
    expect(loaded?.draft).toEqual(draft);
    const r1 = loaded!.files.get('r1')!;
    expect(await r1.file.text()).toBe('photo r1');
    expect(r1.file.name).toBe('r1.jpg');
    expect(r1.file.type).toBe('image/jpeg');
    expect(r1.still).toBeNull();
    const r2 = loaded!.files.get('r2')!;
    expect(await r2.file.text()).toBe('moving pictures');
    expect(r2.file.name).toBe('clip.mp4');
    expect(r2.file.type).toBe('video/mp4');
    expect(await r2.still?.text()).toBe('a still');
  });

  it('keeps each name’s draft apart', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await putRevDraftFiles('bob', 'b1', photoFiles('b1'));
    await saveRevDraft(draftOf('alice', [photo('a1')]));
    await saveRevDraft(draftOf('bob', [photo('b1', { likeEmoji: '😂' })]));

    const alice = await readDraft('alice');
    const bob = await readDraft('bob');
    expect(alice?.draft.revs.map((rev) => rev.id)).toEqual(['a1']);
    expect(bob?.draft.revs.map((rev) => rev.id)).toEqual(['b1']);
    expect(bob?.draft.revs[0].likeEmoji).toBe('😂');
    expect(await readDraft('carol')).toBeNull();
  });

  it('clears one name’s draft and every file under it, and no one else’s', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await putRevDraftFiles('alice', 'a2', photoFiles('a2'));
    await putRevDraftFiles('bob', 'b1', photoFiles('b1'));
    await saveRevDraft(draftOf('alice', [photo('a1'), photo('a2')]));
    await saveRevDraft(draftOf('bob', [photo('b1')]));

    await clearRevDraft('alice');
    expect(await readDraft('alice')).toBeNull();
    expect(
      await withRawStore('files', 'readonly', (files) => files.getAllKeys())
    ).toEqual([`${draftKey('bob')}\u001fb1`]);
    expect((await readDraft('bob'))?.draft.revs).toHaveLength(1);
  });

  it('never lets a save from before a clear land after it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onResult = vi.fn();
    const autosave = createRevDraftAutosave('alice', { onResult });
    autosave.schedule(draftOf('alice', [photo('a1')]));
    await clearRevDraft('alice');
    await vi.advanceTimersByTimeAsync(REV_DRAFT_SAVE_DELAY_MS);
    await autosave.flush();

    expect(onResult).toHaveBeenCalledWith(false);
    expect(
      await withRawStore('drafts', 'readonly', (drafts) =>
        drafts.get(draftKey('alice'))
      )
    ).toBeUndefined();
    expect(getRevDraftSummary('alice')).toBeNull();
  });

  it('refuses a save told an older generation', async () => {
    await clearRevDraft('alice');
    expect(
      await saveRevDraft(draftOf('alice', [photo('a1')]), { generation: 0 })
    ).toBe(false);
    expect(
      await saveRevDraft(draftOf('alice', [photo('a1')]), { generation: 1 })
    ).toBe(true);
  });

  describe('autosave', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    it('waits for edits to pause, then saves the latest once', async () => {
      const onResult = vi.fn();
      const autosave = createRevDraftAutosave('alice', { onResult });
      autosave.schedule(draftOf('alice', [photo('a1')], { updatedAt: 1 }));
      await vi.advanceTimersByTimeAsync(REV_DRAFT_SAVE_DELAY_MS - 1);
      autosave.schedule(
        draftOf('alice', [photo('a1'), photo('a2')], { updatedAt: 2 })
      );
      await vi.advanceTimersByTimeAsync(REV_DRAFT_SAVE_DELAY_MS - 1);
      expect(onResult).not.toHaveBeenCalled();
      expect(
        await withRawStore('drafts', 'readonly', (drafts) =>
          drafts.get(draftKey('alice'))
        )
      ).toBeUndefined();

      await vi.advanceTimersByTimeAsync(1);
      await autosave.flush();
      expect(onResult).toHaveBeenCalledTimes(1);
      expect(onResult).toHaveBeenCalledWith(true);
      expect(await loadRevDraftSummary('alice')).toEqual({
        count: 2,
        updatedAt: 2,
      });
    });

    it('saves at once on flush, and saves nothing after cancel', async () => {
      const onResult = vi.fn();
      const autosave = createRevDraftAutosave('alice', { onResult });
      autosave.schedule(draftOf('alice', [photo('a1')]));
      await autosave.flush();
      expect(onResult).toHaveBeenCalledWith(true);
      expect(await loadRevDraftSummary('alice')).toEqual({
        count: 1,
        updatedAt: 1000,
      });

      autosave.schedule(draftOf('alice', [photo('a1'), photo('a2')]));
      autosave.cancel();
      await vi.advanceTimersByTimeAsync(REV_DRAFT_SAVE_DELAY_MS * 2);
      await autosave.flush();
      expect(onResult).toHaveBeenCalledTimes(1);
      expect((await loadRevDraftSummary('alice'))?.count).toBe(1);
    });

    it('keeps the draft under its own name', async () => {
      const autosave = createRevDraftAutosave('alice');
      autosave.schedule(draftOf('bob', [photo('a1')]));
      await autosave.flush();
      expect(await loadRevDraftSummary('alice')).not.toBeNull();
      expect(await loadRevDraftSummary('bob')).toBeNull();
    });
  });

  it('leaves out Revs whose files are gone, says how many, and mends the record', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await putRevDraftFiles('alice', 'a3', photoFiles('a3'));
    await saveRevDraft(
      draftOf('alice', [photo('a1'), photo('a2'), photo('a3')], { active: 2 })
    );

    const loaded = await readDraft('alice');
    expect(loaded?.missing).toBe(1);
    expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual(['a1', 'a3']);
    // Still on the Rev that was being edited.
    expect(loaded?.draft.active).toBe(1);
    expect(getRevDraftSummary('alice')).toEqual({ count: 2, updatedAt: 1000 });

    const again = await readDraft('alice');
    expect(again?.missing).toBe(0);
    expect(again?.draft.revs.map((rev) => rev.id)).toEqual(['a1', 'a3']);
  });

  it('forgets the draft when none of its files are left', async () => {
    await saveRevDraft(draftOf('alice', [photo('a1'), photo('a2')]));
    const loaded = await readDraft('alice');
    expect(loaded?.missing).toBe(2);
    expect(loaded?.draft.revs).toEqual([]);
    expect(getRevDraftSummary('alice')).toBeNull();
    expect(await readDraft('alice')).toBeNull();
  });

  it('drops one Rev’s files', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await putRevDraftFiles('alice', 'a2', photoFiles('a2'));
    await saveRevDraft(draftOf('alice', [photo('a1'), photo('a2')]));
    await deleteRevDraftFiles('alice', 'a2');
    const loaded = await readDraft('alice');
    expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual(['a1']);
    expect(loaded?.missing).toBe(1);
  });

  it('clears away files no draft lists any more', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await putRevDraftFiles('alice', 'removed', photoFiles('removed'));
    await putRevDraftFiles('bob', 'nobody', photoFiles('nobody'));
    await saveRevDraft(draftOf('alice', [photo('a1')]));

    expect((await readDraft('alice'))?.missing).toBe(0);
    expect(await readDraft('bob')).toBeNull();
    expect(
      await withRawStore('files', 'readonly', (files) => files.getAllKeys())
    ).toEqual([`${draftKey('alice')}\u001fa1`]);
  });

  it('treats a broken record as no draft, and deletes it', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await withRawStore('drafts', 'readwrite', (drafts) =>
      drafts.put({ key: draftKey('alice'), v: 1, name: 'alice', revs: 'no' })
    );

    expect(await readDraft('alice')).toBeNull();
    expect(
      await withRawStore('drafts', 'readonly', (drafts) =>
        drafts.get(draftKey('alice'))
      )
    ).toBeUndefined();
    expect(
      await withRawStore('files', 'readonly', (files) => files.count())
    ).toBe(0);
  });

  it('says a record is from a newer Torq, and never overwrites it', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    const newer = {
      key: draftKey('alice'),
      v: 3,
      name: 'alice',
      revs: [photo('a1')],
      somethingNew: true,
    };
    await withRawStore('drafts', 'readwrite', (drafts) => drafts.put(newer));

    expect(await loadRevDraft('alice')).toEqual({ error: 'newer' });
    expect(await loadRevDraftSummary('alice')).toBeNull();
    // An editor that started empty can't save over it, or throw it away.
    expect(await saveRevDraft(draftOf('alice', [photo('n1')]))).toBe(false);
    expect(await putRevDraftFiles('alice', 'n1', photoFiles('n1'))).toBe(
      'failed'
    );
    await deleteRevDraftFiles('alice', 'a1');
    await clearRevDraft('alice');
    expect(
      await withRawStore('drafts', 'readonly', (drafts) =>
        drafts.get(draftKey('alice'))
      )
    ).toEqual(newer);
    expect(
      await withRawStore('files', 'readonly', (files) => files.getAllKeys())
    ).toEqual([`${draftKey('alice')}\u001fa1`]);
  });

  describe('when the draft can’t be read', () => {
    async function seedTwo() {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await putRevDraftFiles('alice', 'a2', photoFiles('a2'));
      await saveRevDraft(draftOf('alice', [photo('a1'), photo('a2')]));
    }

    function failNextRead() {
      vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementationOnce(
        () => {
          throw new DOMException('The disk said no', 'UnknownError');
        }
      );
    }

    it('says so rather than “no draft”, and nothing overwrites it', async () => {
      await seedTwo();
      failNextRead();
      expect(await loadRevDraft('alice')).toEqual({ error: 'unreadable' });

      // What an editor that started empty would do: pick, save, share.
      const onResult = vi.fn();
      const autosave = createRevDraftAutosave('alice', { onResult });
      expect(await putRevDraftFiles('alice', 'new1', photoFiles('new1'))).toBe(
        'failed'
      );
      autosave.schedule(draftOf('alice', [photo('new1')]));
      await autosave.flush();
      expect(onResult).toHaveBeenCalledWith(false);
      await clearRevDraft('alice');

      const record = await withRawStore<{ revs: RevDraftItem[] }>(
        'drafts',
        'readonly',
        (drafts) => drafts.get(draftKey('alice'))
      );
      expect(record.revs.map((rev) => rev.id)).toEqual(['a1', 'a2']);
      expect(
        await withRawStore('files', 'readonly', (files) => files.count())
      ).toBe(2);
      expect((await readDraft('alice'))?.draft.revs).toHaveLength(2);
    });

    it('is kept again once a load reads it, but a save from before stays out', async () => {
      await seedTwo();
      failNextRead();
      await loadRevDraft('alice');
      const autosave = createRevDraftAutosave('alice');
      autosave.schedule(draftOf('alice', [photo('new1')]));

      const loaded = await readDraft('alice');
      expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual(['a1', 'a2']);
      await autosave.flush();
      expect(
        (await readDraft('alice'))?.draft.revs.map((rev) => rev.id)
      ).toEqual(['a1', 'a2']);

      expect(await saveRevDraft(draftOf('alice', [photo('a1')]))).toBe(true);
      expect(
        (await readDraft('alice'))?.draft.revs.map((rev) => rev.id)
      ).toEqual(['a1']);
    });
  });

  describe('when IndexedDB doesn’t answer', () => {
    /** An open request that only answers when the test says so. */
    function stubOpen() {
      const request = {} as {
        result?: { close: () => void };
        error?: DOMException;
        onsuccess?: () => void;
        onerror?: () => void;
        onblocked?: () => void;
      };
      vi.stubGlobal('indexedDB', { open: vi.fn(() => request) });
      return request;
    }

    beforeEach(async () => {
      await resetRevDraftsForTests();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    it('gives up after a few seconds, and closes a late answer', async () => {
      const request = stubOpen();
      const loading = loadRevDraft('alice');
      await vi.advanceTimersByTimeAsync(3999);
      expect(revDraftsSupported()).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      expect(await loading).toEqual({ error: 'unreadable' });
      // What may be there is never saved over.
      expect(await saveRevDraft(draftOf('alice', [photo('a1')]))).toBe(false);

      const close = vi.fn();
      request.result = { close };
      request.onsuccess?.();
      expect(close).toHaveBeenCalled();
    });

    it('keeps drafts on after an open that was only slow, and opens again next time', async () => {
      const real = indexedDB;
      stubOpen();
      const loading = loadRevDraft('alice');
      await vi.advanceTimersByTimeAsync(4000);
      expect(await loading).toEqual({ error: 'unreadable' });
      expect(revDraftsSupported()).toBe(true);

      vi.stubGlobal('indexedDB', real);
      expect(await loadRevDraft('alice')).toBeNull();
      expect(await saveRevDraft(draftOf('alice', [photo('a1')]))).toBe(true);
    });

    it('leaves a summary unknown when the store is slow, so it is read again', async () => {
      stubOpen();
      const reading = loadRevDraftSummary('alice');
      await vi.advanceTimersByTimeAsync(4000);
      expect(await reading).toBeNull();
      expect(getRevDraftSummary('alice')).toBeUndefined();
    });

    it('gives up soon when another tab holds it up', async () => {
      const request = stubOpen();
      const loading = loadRevDraft('alice');
      // Lets the load get as far as opening.
      await vi.advanceTimersByTimeAsync(0);
      request.onblocked?.();
      await vi.advanceTimersByTimeAsync(1000);
      expect(await loading).toEqual({ error: 'unreadable' });
    });

    it('says a newer Torq made the store', async () => {
      const request = stubOpen();
      const loading = loadRevDraft('alice');
      await vi.advanceTimersByTimeAsync(0);
      request.error = new DOMException('Too old', 'VersionError');
      request.onerror?.();
      expect(await loading).toEqual({ error: 'newer' });
      expect(revDraftsSupported()).toBe(false);
    });
  });

  it('brings back the Rev that was being edited when one before it is dropped', async () => {
    for (const id of ['a1', 'a2', 'a3']) {
      await putRevDraftFiles('alice', id, photoFiles(id));
    }
    await withRawStore('drafts', 'readwrite', (drafts) =>
      drafts.put({
        key: draftKey('alice'),
        v: 1,
        app: 'torq',
        name: 'alice',
        revs: [{ id: 'bad' }, photo('a1'), photo('a2'), photo('a3')],
        active: 1,
        updatedAt: 7,
      })
    );
    const loaded = await readDraft('alice');
    expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual(['a1', 'a2', 'a3']);
    expect(loaded?.draft.active).toBe(0);
  });

  it('saves edits without waiting for photos and videos being kept', async () => {
    const spy = vi.spyOn(IDBDatabase.prototype, 'transaction');
    await saveRevDraft(draftOf('alice', [photo('a1')]));
    expect(spy).toHaveBeenLastCalledWith('drafts', 'readwrite');
    // Emptying it too: the files are left for the next load to clear.
    await saveRevDraft(draftOf('alice', []));
    expect(spy).toHaveBeenLastCalledWith('drafts', 'readwrite');
  });

  it('keeps a photo or video still being written when the draft is emptied', async () => {
    // As when the editor empties the draft (its first Rev isn't kept yet)
    // while a big video is still being written.
    let emptying: Promise<boolean> | undefined;
    const transaction = IDBDatabase.prototype.transaction;
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (
      this: IDBDatabase,
      ...args: Parameters<IDBDatabase['transaction']>
    ) {
      const made = transaction.apply(this, args);
      if (!emptying && args[0] === 'files') {
        emptying = saveRevDraft(draftOf('alice', []));
      }
      return made;
    });
    expect(await putRevDraftFiles('alice', 'a1', photoFiles('a1'))).toBe(
      'saved'
    );
    expect(await emptying).toBe(true);

    // Kept now, so the editor lists it.
    await saveRevDraft(draftOf('alice', [photo('a1')]));
    const loaded = await readDraft('alice');
    expect(loaded?.missing).toBe(0);
    expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual(['a1']);
  });

  it('leaves an emptied draft’s files for the next load to clear away', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await saveRevDraft(draftOf('alice', [photo('a1')]));
    expect(await saveRevDraft(draftOf('alice', []))).toBe(true);
    expect(getRevDraftSummary('alice')).toBeNull();
    expect(
      await withRawStore('files', 'readonly', (files) => files.count())
    ).toBe(1);

    expect(await readDraft('alice')).toBeNull();
    expect(
      await withRawStore('files', 'readonly', (files) => files.count())
    ).toBe(0);
  });

  describe('a photo or video still on its way', () => {
    let roomChecked: () => void = () => undefined;

    beforeEach(() => {
      // Holds each write at its room check until the test lets it go.
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          estimate: () =>
            new Promise((resolve) => {
              roomChecked = () => resolve({ usage: 0, quota: 1000 * MIB });
            }),
        },
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(navigator, 'storage');
    });

    it('is not kept once the draft is cleared', async () => {
      const putting = putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await clearRevDraft('alice');
      roomChecked();
      expect(await putting).toBe('failed');
      expect(
        await withRawStore('files', 'readonly', (files) => files.count())
      ).toBe(0);
    });

    it('is not kept once its Rev is taken out', async () => {
      const putting = putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await deleteRevDraftFiles('alice', 'a1');
      roomChecked();
      expect(await putting).toBe('failed');
      expect(
        await withRawStore('files', 'readonly', (files) => files.count())
      ).toBe(0);
    });

    it('counts as kept when the draft opens meanwhile', async () => {
      const putting = putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await saveRevDraft(draftOf('alice', [photo('a1')]));
      const loading = readDraft('alice');
      roomChecked();
      expect(await putting).toBe('saved');
      const loaded = await loading;
      expect(loaded?.missing).toBe(0);
      expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual(['a1']);
    });
  });

  describe('asking the browser to keep drafts', () => {
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'storage');
    });

    function stubStorage(persisted: boolean) {
      const persist = vi.fn(async () => true);
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: { persisted: async () => persisted, persist },
      });
      return persist;
    }

    it('asks once, after the first photo or video is kept', async () => {
      const persist = stubStorage(false);
      await saveRevDraft(draftOf('alice', [photo('a1')]));
      expect(persist).not.toHaveBeenCalled();
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await putRevDraftFiles('alice', 'a2', photoFiles('a2'));
      await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    });

    it('doesn’t ask when the browser keeps them already', async () => {
      const persist = stubStorage(true);
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(persist).not.toHaveBeenCalled();
    });
  });

  it('checks every Rev it restores, dropping and counting the bad ones', async () => {
    const fillers = Array.from({ length: 9 }, (_, index) => photo(`f${index}`));
    for (const { id } of [
      photo('good'),
      photo('bad-media'),
      photo('bad-video'),
      ...fillers,
      photo('eleventh'),
    ]) {
      await putRevDraftFiles('alice', id, photoFiles(id));
    }
    const good = photo('good', {
      identifier: 'not a QDN identifier',
      likeEmoji: 'not an emoji',
      edit: {
        frame: { background: 'url(evil)', media: { x: 'far' } },
        layers: [caption, { type: 'script', id: 'x' }],
        strokes: [
          stroke,
          { ...stroke, brush: 'laser' },
          { ...stroke, points: [1, 2, 3] },
          { ...stroke, size: -1 },
          { ...stroke, color: 5 },
        ],
      } as unknown as RevDraftItem['edit'],
    });
    await withRawStore('drafts', 'readwrite', (drafts) =>
      drafts.put({
        key: draftKey('alice'),
        v: 1,
        app: 'Torq',
        name: 'alice',
        revs: [
          good,
          { ...photo('bad-media'), media: { type: 'gif' } },
          // A video without its length.
          { ...photo('bad-video'), media: { ...good.media, type: 'video' } },
          good,
          ...fillers,
          photo('eleventh'),
        ],
        active: 99,
        batchId: 'NOT-A-SET',
        updatedAt: 7,
      })
    );

    const loaded = await readDraft('alice');
    // Two bad ones, a repeat, and the eleventh, past the cap of 10.
    expect(loaded?.missing).toBe(4);
    expect(loaded?.draft.revs.map((rev) => rev.id)).toEqual([
      'good',
      ...fillers.map((rev) => rev.id),
    ]);
    expect(loaded?.draft.active).toBe(9);
    expect(loaded?.draft).not.toHaveProperty('batchId');
    const [restored] = loaded!.draft.revs;
    expect(restored).not.toHaveProperty('identifier');
    expect(restored.likeEmoji).toBeNull();
    expect(restored.edit.frame).toEqual({
      background: 'blur',
      media: { x: 540, y: 960, scale: 1, rotation: 0 },
    });
    expect(restored.edit.layers).toEqual([caption]);
    expect(restored.edit.strokes).toEqual([stroke]);
  });

  describe('when the device is full', () => {
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'storage');
    });

    it('says so before writing anything', async () => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: { estimate: async () => ({ usage: 1 * MIB, quota: 6 * MIB }) },
      });
      expect(await putRevDraftFiles('alice', 'a1', photoFiles('a1'))).toBe(
        'quota'
      );
      expect(
        await withRawStore('files', 'readonly', (files) => files.count())
      ).toBe(0);

      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          estimate: async () => ({ usage: 1 * MIB, quota: 100 * MIB }),
        },
      });
      expect(await putRevDraftFiles('alice', 'a1', photoFiles('a1'))).toBe(
        'saved'
      );
    });

    it('tells a write the browser refused for room from any other failure', async () => {
      const failingWrite = (name: string) => () => {
        const transaction = {
          error: null as DOMException | null,
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          objectStore: () => ({
            put: () => {
              setTimeout(() => {
                transaction.error = new DOMException('No room', name);
                transaction.onabort?.();
              });
              return {};
            },
          }),
        };
        return transaction as unknown as IDBTransaction;
      };
      const spy = vi.spyOn(IDBDatabase.prototype, 'transaction');
      spy.mockImplementationOnce(failingWrite('QuotaExceededError'));
      expect(await putRevDraftFiles('alice', 'a1', photoFiles('a1'))).toBe(
        'quota'
      );
      spy.mockImplementationOnce(failingWrite('UnknownError'));
      expect(await putRevDraftFiles('alice', 'a1', photoFiles('a1'))).toBe(
        'failed'
      );
    });
  });

  describe('summaries', () => {
    it('are unknown until read, then follow saves and clears', async () => {
      const listener = vi.fn();
      const unsubscribe = subscribeRevDraftSummaries(listener);
      expect(getRevDraftSummary('alice')).toBeUndefined();
      expect(await loadRevDraftSummary('alice')).toBeNull();
      expect(getRevDraftSummary('alice')).toBeNull();

      listener.mockClear();
      await saveRevDraft(draftOf('alice', [photo('a1'), photo('a2')]));
      expect(listener).toHaveBeenCalled();
      expect(getRevDraftSummary('alice')).toEqual({
        count: 2,
        updatedAt: 1000,
      });

      listener.mockClear();
      await clearRevDraft('alice');
      expect(listener).toHaveBeenCalled();
      expect(getRevDraftSummary('alice')).toBeNull();

      unsubscribe();
      listener.mockClear();
      await saveRevDraft(draftOf('alice', [photo('a1')]));
      expect(listener).not.toHaveBeenCalled();
      expect(getRevDraftSummary('')).toBeNull();
    });

    it('read only the small record, never the files', async () => {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await saveRevDraft(draftOf('alice', [photo('a1')]));
      const spy = vi.spyOn(IDBDatabase.prototype, 'transaction');
      expect(await loadRevDraftSummary('alice')).toEqual({
        count: 1,
        updatedAt: 1000,
      });
      expect(spy).toHaveBeenCalled();
      expect(spy.mock.calls.every(([stores]) => stores === 'drafts')).toBe(
        true
      );
    });

    it('share one read at a time, and an older read never undoes a save', async () => {
      const first = loadRevDraftSummary('alice');
      expect(loadRevDraftSummary('alice')).toBe(first);
      const saved = saveRevDraft(draftOf('alice', [photo('a1')]));
      await first;
      await saved;
      expect(getRevDraftSummary('alice')).toEqual({
        count: 1,
        updatedAt: 1000,
      });
    });
  });

  it('keeps a test copy of Torq’s drafts apart from the real one', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await saveRevDraft(draftOf('alice', [photo('a1')]));

    vi.mocked(currentQortalAppName).mockReturnValue('testing');
    expect(await readDraft('alice')).toBeNull();
    expect(await loadRevDraftSummary('alice')).toBeNull();

    vi.mocked(currentQortalAppName).mockReturnValue('Torq');
    expect((await readDraft('alice'))?.draft.revs).toHaveLength(1);
  });

  it('finds the draft whichever case Torq was opened with', async () => {
    await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
    await saveRevDraft(draftOf('alice', [photo('a1')]));

    vi.mocked(currentQortalAppName).mockReturnValue('torq');
    expect((await readDraft('alice'))?.draft.revs).toHaveLength(1);
  });

  it('makes a new id for every Rev', () => {
    const ids = new Set(Array.from({ length: 20 }, () => newRevDraftId()));
    expect(ids.size).toBe(20);
  });

  describe('on a device without IndexedDB', () => {
    it('turns drafts off, and every call does nothing harmful', async () => {
      await resetRevDraftsForTests();
      vi.stubGlobal('indexedDB', undefined);
      expect(revDraftsSupported()).toBe(false);
      expect(await readDraft('alice')).toBeNull();
      expect(await saveRevDraft(draftOf('alice', [photo('a1')]))).toBe(false);
      expect(await putRevDraftFiles('alice', 'a1', photoFiles('a1'))).toBe(
        'failed'
      );
      await expect(deleteRevDraftFiles('alice', 'a1')).resolves.toBe(undefined);
      await expect(clearRevDraft('alice')).resolves.toBe(undefined);
      expect(await loadRevDraftSummary('alice')).toBeNull();

      const onResult = vi.fn();
      const autosave = createRevDraftAutosave('alice', { onResult });
      autosave.schedule(draftOf('alice', [photo('a1')]));
      await autosave.flush();
      expect(onResult).toHaveBeenCalledWith(false);
    });

    it('turns drafts off when IndexedDB won’t open, such as in a private window', async () => {
      await resetRevDraftsForTests();
      vi.stubGlobal('indexedDB', {
        open: () => {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
      expect(revDraftsSupported()).toBe(true);
      expect(await readDraft('alice')).toBeNull();
      expect(revDraftsSupported()).toBe(false);
    });
  });

  describe('photo layers', () => {
    function photoLayer(id: string): RevImageLayer {
      return {
        id,
        type: 'image',
        identifier: '',
        width: 1080,
        height: 720,
        z: 2,
        x: 540,
        y: 960,
        scale: 0.7,
        rotation: 0,
      };
    }

    const picture = (id: string) =>
      new File([`picture ${id}`], `${id}.webp`, { type: 'image/webp' });

    /** A photo Rev with a caption and these photo layers on it. */
    const photoRev = (id: string, layers: string[]) =>
      photo(id, {
        edit: {
          frame,
          layers: [caption, ...layers.map(photoLayer)],
          strokes: [],
        },
      });

    const fileKeys = () =>
      withRawStore('files', 'readonly', (files) => files.getAllKeys());

    it('brings a photo layer back with its picture, under a version 2 record', async () => {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      expect(await putRevDraftPhoto('alice', 'a1', 'p1', picture('p1'))).toBe(
        'saved'
      );
      const draft = draftOf('alice', [photoRev('a1', ['p1'])]);
      await saveRevDraft(draft);

      const loaded = await readDraft('alice');
      expect(loaded?.missing).toBe(0);
      expect(loaded?.missingPhotos).toBe(0);
      expect(loaded?.draft).toEqual(draft);
      const kept = loaded!.files.get('a1')!.photos!.get('p1')!;
      expect(kept.type).toBe('image/webp');
      expect(await kept.text()).toBe('picture p1');
      // Its Rev's own file is still its own.
      expect(await loaded!.files.get('a1')!.file.text()).toBe('photo a1');
      expect(
        await withRawStore('drafts', 'readonly', (drafts) =>
          drafts.get(draftKey('alice'))
        )
      ).toMatchObject({ v: 2 });
    });

    it('still reads a version 1 draft', async () => {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await withRawStore('drafts', 'readwrite', (drafts) =>
        drafts.put({
          key: draftKey('alice'),
          v: 1,
          app: 'torq',
          name: 'alice',
          revs: [photo('a1')],
          active: 0,
          updatedAt: 3,
        })
      );
      const loaded = await readDraft('alice');
      expect(loaded?.draft.revs).toEqual([photo('a1')]);
      expect(loaded?.files.get('a1')?.photos?.size).toBe(0);
    });

    it('leaves off a photo whose picture is gone, says how many, and mends the record', async () => {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await putRevDraftPhoto('alice', 'a1', 'kept', picture('kept'));
      await saveRevDraft(draftOf('alice', [photoRev('a1', ['kept', 'gone'])]));

      const loaded = await readDraft('alice');
      expect(loaded?.missing).toBe(0);
      expect(loaded?.missingPhotos).toBe(1);
      expect(
        loaded?.draft.revs[0].edit.layers.map((layer) => layer.id)
      ).toEqual(['caption', 'kept']);
      const again = await readDraft('alice');
      expect(again?.missingPhotos).toBe(0);
      expect(again?.draft.revs[0].edit.layers).toHaveLength(2);
    });

    it('clears away a picture no photo layer lists any more', async () => {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await putRevDraftPhoto('alice', 'a1', 'kept', picture('kept'));
      // Taken off the Rev before it was saved again.
      await putRevDraftPhoto('alice', 'a1', 'old', picture('old'));
      await saveRevDraft(draftOf('alice', [photoRev('a1', ['kept'])]));

      await readDraft('alice');
      expect(await fileKeys()).toEqual([
        `${draftKey('alice')}\u001fa1`,
        `${draftKey('alice')}\u001fa1\u001ekept`,
      ]);
    });

    it('drops a Rev’s pictures with its files, and no other Rev’s', async () => {
      for (const id of ['a1', 'a10']) {
        await putRevDraftFiles('alice', id, photoFiles(id));
        await putRevDraftPhoto('alice', id, 'p', picture(id));
      }
      await deleteRevDraftFiles('alice', 'a1');
      expect(await fileKeys()).toEqual([
        `${draftKey('alice')}\u001fa10`,
        `${draftKey('alice')}\u001fa10\u001ep`,
      ]);
      // A picture still on its way for the Rev taken out isn't kept.
      expect(await putRevDraftPhoto('alice', 'a1', 'late', picture('l'))).toBe(
        'failed'
      );
    });

    it('goes with the draft when it is cleared', async () => {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await putRevDraftPhoto('alice', 'a1', 'p1', picture('p1'));
      await saveRevDraft(draftOf('alice', [photoRev('a1', ['p1'])]));
      await clearRevDraft('alice');
      expect(await fileKeys()).toEqual([]);
    });

    it('refuses a picture without a name, Rev, or layer', async () => {
      expect(await putRevDraftPhoto('', 'a1', 'p', picture('p'))).toBe(
        'failed'
      );
      expect(await putRevDraftPhoto('alice', '', 'p', picture('p'))).toBe(
        'failed'
      );
      expect(await putRevDraftPhoto('alice', 'a1', '', picture('p'))).toBe(
        'failed'
      );
    });

    it('says when there isn’t room for a picture', async () => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: { estimate: async () => ({ usage: 1 * MIB, quota: 6 * MIB }) },
      });
      try {
        expect(await putRevDraftPhoto('alice', 'a1', 'p', picture('p'))).toBe(
          'quota'
        );
      } finally {
        Reflect.deleteProperty(navigator, 'storage');
      }
    });

    it('is waited for by a load, so a photo just added is kept', async () => {
      await putRevDraftFiles('alice', 'a1', photoFiles('a1'));
      await saveRevDraft(draftOf('alice', [photoRev('a1', ['p1'])]));
      const writing = putRevDraftPhoto('alice', 'a1', 'p1', picture('p1'));
      const loaded = await readDraft('alice');
      expect(await writing).toBe('saved');
      expect(loaded?.missingPhotos).toBe(0);
      expect(loaded?.files.get('a1')?.photos?.has('p1')).toBe(true);
    });
  });
});
