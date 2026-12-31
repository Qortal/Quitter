import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import {
  AVATAR_CHECK_GAP_MS,
  AVATAR_SIDE,
  AVATAR_STORE_MAX_BYTES,
  AVATAR_STORE_WAIT_MS,
  alwaysCheckAvatar,
  avatarStorePending,
  loadStoredAvatars,
  noteAvatarShown,
  resetAvatarStore,
  storedAvatarUrl,
  type StoredAvatar,
} from '../../utils/avatarStore';
import {
  AVATAR_STORE,
  readAllFrom,
  resetDeviceCache,
  writeTo,
} from '../../utils/deviceCache';
import {
  loadedAvatarSrc,
  rememberLoadedAvatar,
  useAvatarSrc,
} from '../../utils/loadedAvatar';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import {
  isAvatarMissing,
  resetMissingAvatars,
} from '../../utils/missingAvatars';
import { gifBytes, webpBytes } from '../../test/pictureBytes';

// Node's own Blob: unlike jsdom's, IndexedDB (fake-indexeddb, through
// structuredClone) gives it back as a Blob.
const NodeBlob = (
  globalThis as unknown as {
    process: { getBuiltinModule(id: string): { Blob: typeof Blob } };
  }
).process.getBuiltinModule('node:buffer').Blob;

const CHECK_WAIT_MS = 1500;
const realCreateObjectUrl = URL.createObjectURL;
const realRevokeObjectUrl = URL.revokeObjectURL;

type FakeImage = {
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  onload: (() => void) | null;
};

let made: FakeImage[];
let resized: Array<{ resizeWidth: number; resizeHeight: number }>;

function picture(width: number, height: number): HTMLImageElement {
  return { naturalWidth: width, naturalHeight: height } as HTMLImageElement;
}

function record(name: string, extra: Partial<StoredAvatar> = {}): StoredAvatar {
  return {
    key: name.toLowerCase(),
    name,
    blob: new NodeBlob([new Uint8Array(3000)], { type: 'image/webp' }),
    savedAt: Date.now(),
    animated: false,
    ...extra,
  };
}

/**
 * A node whose avatar search answers with these versions, and whose avatars
 * are these files (a still WebP for any other name).
 */
function nodeWithVersions(
  versions: Record<string, string>,
  pictures: Record<string, Uint8Array> = {}
) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = decodeURIComponent(new URL(url, 'http://node').pathname);
    const avatar = /^\/arbitrary\/THUMBNAIL\/(.+)\/qortal_avatar$/.exec(path);
    if (avatar) {
      const file = pictures[avatar[1]] ?? webpBytes();
      const range = (init?.headers as Record<string, string> | undefined)
        ?.Range;
      const body = range
        ? file.slice(0, Number(range.split('-')[1]) + 1)
        : file;
      return {
        ok: true,
        status: range ? 206 : 200,
        arrayBuffer: async () => body.slice().buffer,
      };
    }
    const asked = new URL(url, 'http://node').searchParams.getAll('name');
    return {
      ok: true,
      json: async () =>
        asked
          .filter((name) => versions[name] !== undefined)
          .map((name) => ({
            name,
            identifier: 'qortal_avatar',
            latestSignature: versions[name],
          })),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function askedNames(fetchMock: ReturnType<typeof vi.fn>, call = 0) {
  return new URL(
    String(fetchMock.mock.calls[call][0]),
    'http://node'
  ).searchParams.getAll('name');
}

/** How each avatar file was read: its start (a range) or all of it. */
function pictureReads(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls
    .filter(([url]) => String(url).includes('/qortal_avatar'))
    .map(([, init]) => init);
}

const READ_START = { headers: { Range: 'bytes=0-4095' } };
const READ_ALL = { cache: 'force-cache' };

/** Lets the copy on its way (resize, encode, write) finish. */
async function settle() {
  for (let round = 0; round < 6; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('avatars kept on this device', () => {
  beforeEach(async () => {
    resetAvatarStore();
    resetMissingAvatars();
    resetDeviceCache();
    globalThis.indexedDB = new IDBFactory();
    made = [];
    resized = [];
    vi.stubGlobal('Blob', NodeBlob);
    let urls = 0;
    URL.createObjectURL = vi.fn(() => `blob:torq/${(urls += 1)}`);
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(
        async (
          _image: unknown,
          options: { resizeWidth: number; resizeHeight: number }
        ) => {
          resized.push(options);
          return { close: vi.fn() };
        }
      )
    );
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return { drawImage: vi.fn() };
        }
        async convertToBlob({ type }: { type: string }) {
          return new NodeBlob([new Uint8Array(4000)], { type });
        }
      }
    );
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        naturalWidth = 400;
        naturalHeight = 400;
        onload: (() => void) | null = null;
        constructor() {
          made.push(this);
        }
      }
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    resetAvatarStore();
    resetDeviceCache();
    URL.createObjectURL = realCreateObjectUrl;
    URL.revokeObjectURL = realRevokeObjectUrl;
    vi.unstubAllGlobals();
  });

  it('shows a copy kept on this device at once, without asking the node', async () => {
    const fetchMock = nodeWithVersions({});
    await writeTo(AVATAR_STORE, [record('Ann')]);

    await loadStoredAvatars();

    const src = storedAvatarUrl('Ann');
    expect(src).toMatch(/^blob:/);
    expect(loadedAvatarSrc('ann')).toBe(src);
    const { result } = renderHook(() => useAvatarSrc('Ann'));
    expect(result.current).toBe(src);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps a small copy of a thumbnail that loads, for the next open', async () => {
    const fetchMock = nodeWithVersions({ Bo: 'sig-bo' });
    await loadStoredAvatars();

    rememberLoadedAvatar('Bo', qortalAvatarUrl('Bo'), picture(853, 1280));
    await settle();

    // 160 px on the short side, the same shape.
    expect(resized).toEqual([
      { resizeWidth: AVATAR_SIDE, resizeHeight: 240, resizeQuality: 'high' },
    ]);
    expect(loadedAvatarSrc('Bo')).toMatch(/^blob:/);
    // The full picture isn't held in memory as well.
    expect(made).toHaveLength(0);
    // A still WebP: the file's start says so.
    expect(pictureReads(fetchMock)).toEqual([READ_START]);

    // The next open.
    resetAvatarStore();
    await loadStoredAvatars();
    expect(storedAvatarUrl('Bo')).toMatch(/^blob:/);
    const [kept] = await readAllFrom<StoredAvatar>(AVATAR_STORE);
    expect(kept).toMatchObject({ key: 'bo', name: 'Bo', animated: false });
    expect(kept.blob.type).toBe('image/webp');
  });

  it('keeps a moving GIF as it is, where a small copy would stop it', async () => {
    const gif = gifBytes(3);
    const fetchMock = nodeWithVersions({}, { 'Gif Fan': gif });
    await loadStoredAvatars();

    rememberLoadedAvatar(
      'Gif Fan',
      qortalAvatarUrl('Gif Fan'),
      picture(400, 400)
    );
    await settle();

    // The file's start, then all of it from the browser's copy.
    expect(pictureReads(fetchMock)).toEqual([READ_START, READ_ALL]);
    expect(storedAvatarUrl('Gif Fan')).toMatch(/^blob:/);
    const [kept] = await readAllFrom<StoredAvatar>(AVATAR_STORE);
    expect(kept).toMatchObject({ key: 'gif fan', animated: true });
    expect(kept.blob.type).toBe('image/gif');
    expect(kept.blob.size).toBe(gif.length);
  });

  it('keeps an animated WebP as it is, and a one-frame GIF small', async () => {
    const fetchMock = nodeWithVersions(
      {},
      { Moves: webpBytes({ animated: true }), Still: gifBytes(1) }
    );
    await loadStoredAvatars();

    rememberLoadedAvatar('Moves', qortalAvatarUrl('Moves'), picture(400, 400));
    rememberLoadedAvatar('Still', qortalAvatarUrl('Still'), picture(400, 400));
    await settle();

    const kept = await readAllFrom<StoredAvatar>(AVATAR_STORE);
    const moves = kept.find((entry) => entry.key === 'moves');
    const still = kept.find((entry) => entry.key === 'still');
    expect(moves).toMatchObject({ animated: true });
    expect(moves?.blob.type).toBe('image/webp');
    expect(still).toMatchObject({ animated: false });
    expect(resized).toHaveLength(2);
    // Only a GIF's whole file can say how many frames it has.
    expect(pictureReads(fetchMock)).toHaveLength(4);
  });

  it('keeps no copy while the node can’t say whether a picture moves', async () => {
    const fetchMock = nodeWithVersions({});
    fetchMock.mockImplementationOnce(async () => ({ ok: false, status: 500 }));
    await loadStoredAvatars();

    rememberLoadedAvatar('Kim', qortalAvatarUrl('Kim'), picture(400, 400));
    await settle();
    expect(storedAvatarUrl('Kim')).toBeUndefined();
    expect(await readAllFrom(AVATAR_STORE)).toEqual([]);

    // The next time it loads asks again.
    rememberLoadedAvatar('Kim', qortalAvatarUrl('Kim'), picture(400, 400));
    await settle();
    expect(storedAvatarUrl('Kim')).toMatch(/^blob:/);
  });

  it('looks once at a copy kept before, and keeps the GIF it was a frame of', async () => {
    const checkedAt = Date.now();
    await writeTo(AVATAR_STORE, [
      record('Old', { animated: undefined, version: 'sig-old', checkedAt }),
      record('Plain', { animated: undefined, version: 'sig-p', checkedAt }),
    ]);
    const fetchMock = nodeWithVersions({}, { Old: gifBytes(2) });
    await loadStoredAvatars();
    const oldBefore = storedAvatarUrl('Old');
    const plainBefore = storedAvatarUrl('Plain');

    noteAvatarShown('Old');
    noteAvatarShown('Plain');
    noteAvatarShown('Old');
    await settle();

    expect(storedAvatarUrl('Old')).toMatch(/^blob:/);
    expect(storedAvatarUrl('Old')).not.toBe(oldBefore);
    expect(storedAvatarUrl('Plain')).toBe(plainBefore);
    const kept = await readAllFrom<StoredAvatar>(AVATAR_STORE);
    const old = kept.find((entry) => entry.key === 'old');
    expect(old).toMatchObject({ animated: true, version: 'sig-old' });
    expect(old?.blob.type).toBe('image/gif');
    expect(kept.find((entry) => entry.key === 'plain')).toMatchObject({
      animated: false,
    });
    // Old: its start and all of it; Plain: its start. No search was due.
    expect(pictureReads(fetchMock)).toEqual([READ_START, READ_START, READ_ALL]);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    noteAvatarShown('Old');
    noteAvatarShown('Plain');
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('only keeps the name’s own thumbnail', async () => {
    await loadStoredAvatars();

    rememberLoadedAvatar('Cy', qortalAvatarUrl('Some App'), picture(400, 400));
    rememberLoadedAvatar(
      'Cy',
      '/arbitrary/IMAGE/Cy/qortal_avatar',
      picture(400, 400)
    );
    await settle();

    expect(resized).toHaveLength(0);
    expect(storedAvatarUrl('Cy')).toBeUndefined();
  });

  it('keeps nothing before this device’s copies are read', async () => {
    rememberLoadedAvatar('Dee', qortalAvatarUrl('Dee'), picture(400, 400));
    await settle();

    expect(resized).toHaveLength(0);
    expect(await readAllFrom(AVATAR_STORE)).toEqual([]);
  });

  it('waits a moment for the copies, then downloads anyway', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // A database that never answers.
    globalThis.indexedDB = {
      open: () => ({}),
    } as unknown as IDBFactory;
    void loadStoredAvatars();

    const { result } = renderHook(() => useAvatarSrc('Eve'));
    expect(avatarStorePending()).toBe(true);
    expect(result.current).toBeUndefined();

    act(() => {
      vi.advanceTimersByTime(AVATAR_STORE_WAIT_MS);
    });
    expect(avatarStorePending()).toBe(false);
    expect(result.current).toBe(qortalAvatarUrl('Eve'));
  });

  it('checks the copies on screen with one search, at most every 15 minutes', async () => {
    const old = Date.now() - AVATAR_CHECK_GAP_MS - 1000;
    await writeTo(AVATAR_STORE, [
      record('Fay', { version: 'sig-fay', checkedAt: old }),
      record('Gus', { version: 'sig-gus', checkedAt: old }),
    ]);
    const fetchMock = nodeWithVersions({ Fay: 'sig-fay', Gus: 'sig-gus' });
    await loadStoredAvatars();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    noteAvatarShown('Fay');
    noteAvatarShown('Gus');
    noteAvatarShown('Fay');
    await vi.advanceTimersByTimeAsync(CHECK_WAIT_MS);
    vi.useRealTimers();
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(askedNames(fetchMock)).toEqual(['Fay', 'Gus']);
    const fay = storedAvatarUrl('Fay');

    // The next open, a minute later: no need to ask again.
    resetAvatarStore();
    await loadStoredAvatars();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    noteAvatarShown('Fay');
    noteAvatarShown('Gus');
    await vi.advanceTimersByTimeAsync(CHECK_WAIT_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fay).toMatch(/^blob:/);
    expect(made).toHaveLength(0);
  });

  it('downloads a changed avatar again and shows it once kept', async () => {
    await writeTo(AVATAR_STORE, [record('Hal', { version: 'sig-old' })]);
    nodeWithVersions({ Hal: 'sig-new' });
    await loadStoredAvatars();
    const before = storedAvatarUrl('Hal');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    noteAvatarShown('Hal');
    await vi.advanceTimersByTimeAsync(CHECK_WAIT_MS);
    vi.useRealTimers();
    await settle();

    // The old copy shows until the new picture is in.
    expect(storedAvatarUrl('Hal')).toBe(before);
    expect(made.map((image) => image.src)).toEqual([qortalAvatarUrl('Hal')]);

    made[0].onload?.();
    await settle();

    const after = storedAvatarUrl('Hal');
    expect(after).toMatch(/^blob:/);
    expect(after).not.toBe(before);
    const [kept] = await readAllFrom<StoredAvatar>(AVATAR_STORE);
    expect(kept.version).toBe('sig-new');
  });

  it('drops a copy whose avatar was removed', async () => {
    await writeTo(AVATAR_STORE, [record('Ida', { version: 'sig-ida' })]);
    nodeWithVersions({});
    await loadStoredAvatars();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    noteAvatarShown('Ida');
    await vi.advanceTimersByTimeAsync(CHECK_WAIT_MS);
    vi.useRealTimers();
    await settle();

    expect(storedAvatarUrl('Ida')).toBeUndefined();
    expect(isAvatarMissing('Ida')).toBe(true);
    expect(await readAllFrom(AVATAR_STORE)).toEqual([]);
  });

  it('checks your own avatar on every open', async () => {
    await writeTo(AVATAR_STORE, [
      record('Me', { version: 'sig-me', checkedAt: Date.now() }),
    ]);
    const fetchMock = nodeWithVersions({ Me: 'sig-me' });
    await loadStoredAvatars();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    noteAvatarShown('Me');
    await vi.advanceTimersByTimeAsync(CHECK_WAIT_MS);
    expect(fetchMock).not.toHaveBeenCalled();

    alwaysCheckAvatar('Me');
    await vi.advanceTimersByTimeAsync(CHECK_WAIT_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stays within its size, dropping the copies seen longest ago', async () => {
    const megabyte = 1024 * 1024;
    const count = AVATAR_STORE_MAX_BYTES / megabyte;
    const big = (name: string, savedAt: number) => ({
      ...record(name, { savedAt }),
      blob: new NodeBlob([new Uint8Array(megabyte)]),
    });
    const now = Date.now();
    await writeTo(
      AVATAR_STORE,
      Array.from({ length: count }, (_, index) =>
        big(`n${index}`, now - (count - index) * 1000)
      )
    );
    nodeWithVersions({});
    await loadStoredAvatars();

    rememberLoadedAvatar('Jo', qortalAvatarUrl('Jo'), picture(400, 400));
    await settle();

    expect(storedAvatarUrl('Jo')).toMatch(/^blob:/);
    expect(storedAvatarUrl('n0')).toBeUndefined();
    expect(storedAvatarUrl('n1')).toMatch(/^blob:/);
    const keys = (await readAllFrom<StoredAvatar>(AVATAR_STORE)).map(
      (entry) => entry.key
    );
    expect(keys).toHaveLength(count);
    expect(keys).not.toContain('n0');
    expect(keys).toContain('jo');
  });

  it('gives moving pictures room of their own', async () => {
    const megabyte = 1024 * 1024;
    const count = AVATAR_STORE_MAX_BYTES / megabyte;
    const now = Date.now();
    // Small copies fill their room…
    await writeTo(
      AVATAR_STORE,
      Array.from({ length: count }, (_, index) => ({
        ...record(`n${index}`, { savedAt: now - (count - index) * 1000 }),
        blob: new NodeBlob([new Uint8Array(megabyte)]),
      }))
    );
    nodeWithVersions({}, { Gif: gifBytes(2) });
    await loadStoredAvatars();

    rememberLoadedAvatar('Gif', qortalAvatarUrl('Gif'), picture(400, 400));
    await settle();

    // …and a moving picture pushes none of them out.
    expect(storedAvatarUrl('Gif')).toMatch(/^blob:/);
    expect(storedAvatarUrl('n0')).toMatch(/^blob:/);
    expect(await readAllFrom(AVATAR_STORE)).toHaveLength(count + 1);
  });
});
