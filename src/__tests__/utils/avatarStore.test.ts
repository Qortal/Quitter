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
    ...extra,
  };
}

/** A node whose avatar search answers with these versions. */
function nodeWithVersions(versions: Record<string, string>) {
  const fetchMock = vi.fn(async (url: string) => {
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
    nodeWithVersions({ Bo: 'sig-bo' });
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

    // The next open.
    resetAvatarStore();
    await loadStoredAvatars();
    expect(storedAvatarUrl('Bo')).toMatch(/^blob:/);
    const [kept] = await readAllFrom<StoredAvatar>(AVATAR_STORE);
    expect(kept).toMatchObject({ key: 'bo', name: 'Bo' });
    expect(kept.blob.type).toBe('image/webp');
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
});
