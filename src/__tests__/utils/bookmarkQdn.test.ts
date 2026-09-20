import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  objectToBase64: vi.fn(async (value: unknown) => `b64:${JSON.stringify(value)}`),
}));

const qortalRequestMock = vi.fn();
(global as any).qortalRequest = qortalRequestMock;

import {
  buildBookmarkIdentifier,
  fetchBookmarksFromQdn,
  publishBookmarksToQdn,
} from '../../utils/bookmarkQdn';
import {
  addBookmark,
  createFolder,
  emptyBookmarkStore,
} from '../../utils/bookmarkHelpers';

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

  it('publishes folders and bookmarks for the current account', async () => {
    const ops = makeOps();
    qortalRequestMock.mockResolvedValueOnce(true);
    let store = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1);
    store = createFolder(store, 'Ideas', 2, 'folder_ideas');

    await publishBookmarksToQdn('alice', store, ops);

    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'PUBLISH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name: 'alice',
      identifier: 'BOOKMARK_HASH',
      data64: expect.stringContaining('"folders"'),
      title: 'bookmarks',
      filename: 'bookmarks.json',
    });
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

  it('returns null when the bookmark resource is missing', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('not found'));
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
