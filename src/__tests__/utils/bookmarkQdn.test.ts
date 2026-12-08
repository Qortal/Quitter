import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  objectToBase64: vi.fn(async (value: unknown) => `b64:${JSON.stringify(value)}`),
}));

const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

import {
  buildBookmarkIdentifier,
  fetchBookmarksFromQdn,
} from '../../utils/bookmarkQdn';

const makeOps = (bookmarkHash = 'BOOKMARK_HASH') => ({
  hashString: vi.fn(async (input: string) =>
    input === 'bookmark' ? bookmarkHash : `${input}_HASH`
  ),
});

describe('bookmarkQdn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds a stable bookmark identifier from the bookmark entity', async () => {
    const ops = makeOps();
    await expect(buildBookmarkIdentifier(ops)).resolves.toBe('BOOKMARK_HASH');
    expect(ops.hashString).toHaveBeenCalledWith('bookmark', 14);
  });

  it('reads the most recently saved bookmark store from QDN', async () => {
    qortalRequestMock.mockResolvedValueOnce({
      folders: [{ id: 'folder_ideas', name: 'Ideas', createdAt: 2 }],
      bookmarks: [
        {
          id: 'bob::POST_1',
          postName: 'bob',
          postIdentifier: 'POST_1',
          folderId: 'folder_ideas',
          createdAt: 1,
        },
      ],
      updatedAt: 99,
    });

    await expect(fetchBookmarksFromQdn('alice', makeOps())).resolves.toEqual({
      folders: [{ id: 'folder_ideas', name: 'Ideas', createdAt: 2 }],
      bookmarks: [
        {
          id: 'bob::POST_1',
          postName: 'bob',
          postIdentifier: 'POST_1',
          folderId: 'folder_ideas',
          createdAt: 1,
        },
      ],
      updatedAt: 99,
    });
  });

  it('passes on a failed fetch, so it is not taken for nothing saved', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('timeout'));
    await expect(fetchBookmarksFromQdn('alice', makeOps())).rejects.toThrow(
      'timeout'
    );
  });

  it('reads no bookmarks from a document that holds something else', async () => {
    qortalRequestMock.mockResolvedValueOnce({ text: 'hello' });
    await expect(fetchBookmarksFromQdn('alice', makeOps())).resolves.toBeNull();
  });

  it('reads a base64 bookmark document from QDN', async () => {
    const store = {
      folders: [],
      bookmarks: [
        {
          id: 'bob::POST_1',
          postName: 'bob',
          postIdentifier: 'POST_1',
          folderId: null,
          createdAt: 1,
        },
      ],
      updatedAt: 20,
    };
    qortalRequestMock.mockResolvedValueOnce(btoa(JSON.stringify(store)));

    await expect(fetchBookmarksFromQdn('alice', makeOps())).resolves.toEqual(
      store
    );
  });
});
