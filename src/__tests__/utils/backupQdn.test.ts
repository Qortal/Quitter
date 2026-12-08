import { describe, it, expect, vi, beforeEach } from 'vitest';

// UTF-8 text to base64 and back, as Hub and qapp-core do it.
const toBase64 = vi.hoisted(
  () => (text: string) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(text)))
);
const fromBase64 = (base64: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  );

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  objectToBase64: vi.fn(async (value: unknown) =>
    toBase64(JSON.stringify(value))
  ),
}));

vi.mock('../../utils/qdnMemoryCache', () => ({
  invalidateQdnResource: vi.fn(),
}));

const qortalRequestMock = vi.fn();
(globalThis as unknown as { qortalRequest: unknown }).qortalRequest =
  qortalRequestMock;

import {
  BACKUP_SERVICE,
  fetchBackup,
  fetchOldBackups,
  findBackupTime,
  publishBackup,
  readBackup,
  type TorqBackup,
} from '../../utils/backupQdn';
import {
  collectSettingsSnapshot,
  defaultSettingsValues,
} from '../../utils/settingsQdn';
import { addBookmark, emptyBookmarkStore } from '../../utils/bookmarkHelpers';
import { invalidateQdnResource } from '../../utils/qdnMemoryCache';

const ops = () => ({
  hashString: vi.fn(async (input: string) => `${input.toUpperCase()}_HASH`),
});

const backup = (): TorqBackup => ({
  version: 1,
  savedAt: 300,
  settings: collectSettingsSnapshot(
    { ...defaultSettingsValues(), hiddenWords: ['café', 'spam'] },
    200
  ),
  bookmarks: {
    ...addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 100),
    updatedAt: 150,
  },
});

/** The parts of a qortalRequest these tests look at. */
interface Request {
  action: string;
  service?: string;
  name?: string;
  identifier?: string;
  base64?: string;
  encryptedData?: string;
  data64?: string;
  [key: string]: unknown;
}

/**
 * A node that keeps what is published, and an account key that "seals" by
 * wrapping: enough to see what goes out, and that it comes back.
 */
function fakeNode() {
  const published = new Map<string, string>();
  const key = (request: Request) =>
    `${request.service}/${String(request.name).toLowerCase()}/${request.identifier}`;
  qortalRequestMock.mockImplementation(async (request: Request) => {
    switch (request.action) {
      case 'ENCRYPT_DATA':
        return `sealed(${request.base64})`;
      case 'DECRYPT_DATA': {
        const match = /^sealed\((.*)\)$/.exec(request.encryptedData ?? '');
        if (!match) throw new Error('Unable to decrypt');
        return match[1];
      }
      case 'PUBLISH_QDN_RESOURCE':
        published.set(key(request), request.data64 ?? '');
        return true;
      case 'FETCH_QDN_RESOURCE': {
        const data = published.get(key(request));
        if (data === undefined) throw new Error('Resource not found');
        return data;
      }
      default:
        throw new Error(`Unexpected ${request.action}`);
    }
  });
  return published;
}

const calls = (action: string) =>
  qortalRequestMock.mock.calls
    .map(([request]) => request as Request)
    .filter((request) => request.action === action);

describe('backupQdn', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
    vi.mocked(invalidateQdnResource).mockClear();
  });

  it('seals the backup for the account alone, then publishes it as one private document', async () => {
    fakeNode();

    await publishBackup('alice', backup(), ops());

    const [seal] = calls('ENCRYPT_DATA');
    expect(JSON.parse(fromBase64(seal.base64 ?? ''))).toEqual(backup());
    expect(calls('PUBLISH_QDN_RESOURCE')).toEqual([
      {
        action: 'PUBLISH_QDN_RESOURCE',
        service: BACKUP_SERVICE,
        name: 'alice',
        identifier: 'TORQ_BACKUP_HASH',
        data64: `sealed(${seal.base64})`,
        title: 'Torq backup',
      },
    ]);
    expect(BACKUP_SERVICE).toBe('DOCUMENT_PRIVATE');
    expect(invalidateQdnResource).toHaveBeenCalledWith({
      name: 'alice',
      service: BACKUP_SERVICE,
      identifier: 'TORQ_BACKUP_HASH',
    });
  });

  it('opens the backup it sealed, words in any language included', async () => {
    fakeNode();
    await publishBackup('alice', backup(), ops());

    await expect(fetchBackup('alice', ops())).resolves.toEqual(backup());
    expect(calls('FETCH_QDN_RESOURCE')[0]).toMatchObject({
      service: BACKUP_SERVICE,
      name: 'alice',
      identifier: 'TORQ_BACKUP_HASH',
      encoding: 'base64',
    });
  });

  it('publishes nothing when the backup could not be sealed', async () => {
    qortalRequestMock.mockResolvedValueOnce({ error: 'No key' });

    await expect(publishBackup('alice', backup(), ops())).rejects.toThrow(
      'No key'
    );
    expect(calls('PUBLISH_QDN_RESOURCE')).toEqual([]);
  });

  it('passes on a failed fetch or a backup it cannot open', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('timeout'));
    await expect(fetchBackup('alice', ops())).rejects.toThrow('timeout');

    qortalRequestMock.mockResolvedValueOnce({ error: 'Resource not found' });
    await expect(fetchBackup('alice', ops())).rejects.toThrow(
      'Resource not found'
    );

    qortalRequestMock
      .mockResolvedValueOnce('c2VhbGVk')
      .mockRejectedValueOnce(new Error('Unable to decrypt'));
    await expect(fetchBackup('alice', ops())).rejects.toThrow(
      'Unable to decrypt'
    );
  });

  it('reads no backup from a document that holds something else', async () => {
    qortalRequestMock
      .mockResolvedValueOnce('c2VhbGVk')
      .mockResolvedValueOnce(toBase64('not json'));
    await expect(fetchBackup('alice', ops())).resolves.toBeNull();

    expect(readBackup(null)).toBeNull();
    expect(readBackup({ settings: {} })).toBeNull();
    expect(readBackup({ version: 1, text: 'hello' })).toBeNull();
    expect(readBackup({ version: 1, bookmarks: emptyBookmarkStore() })).toEqual(
      {
        version: 1,
        savedAt: 0,
        settings: null,
        bookmarks: emptyBookmarkStore(),
      }
    );
  });

  it("finds when the name's backup was last saved, or that it has none", async () => {
    qortalRequestMock.mockResolvedValueOnce([
      { name: 'alice', identifier: 'OTHER_HASH', created: 1, updated: 2 },
      { name: 'bob', identifier: 'TORQ_BACKUP_HASH', created: 3, updated: 4 },
      {
        name: 'Alice',
        identifier: 'TORQ_BACKUP_HASH',
        created: 10,
        updated: 20,
      },
    ]);
    await expect(findBackupTime('alice', ops())).resolves.toBe(20);
    expect(calls('SEARCH_QDN_RESOURCES')[0]).toMatchObject({
      service: BACKUP_SERVICE,
      name: 'alice',
      identifier: 'TORQ_BACKUP_HASH',
      exactMatchNames: true,
    });

    qortalRequestMock.mockResolvedValueOnce([
      { name: 'alice', identifier: 'TORQ_BACKUP_HASH', created: 10 },
    ]);
    await expect(findBackupTime('alice', ops())).resolves.toBe(10);

    qortalRequestMock.mockResolvedValueOnce([]);
    await expect(findBackupTime('alice', ops())).resolves.toBeNull();
  });

  it('throws when the search fails, so that is not taken for no backup', async () => {
    qortalRequestMock.mockResolvedValueOnce({ error: 'node unreachable' });
    await expect(findBackupTime('alice', ops())).rejects.toThrow(
      'node unreachable'
    );
    qortalRequestMock.mockRejectedValueOnce(new Error('timeout'));
    await expect(findBackupTime('alice', ops())).rejects.toThrow('timeout');
  });

  describe('the public documents from before backups were sealed', () => {
    const oldSettings = collectSettingsSnapshot(
      { ...defaultSettingsValues(), hiddenUsers: ['carol'] },
      50
    );
    const oldBookmarks = addBookmark(emptyBookmarkStore(), 'dan', 'POST_9', 60);

    function oldNode(docs: Record<string, unknown>) {
      qortalRequestMock.mockImplementation(async (request: Request) => {
        const doc = docs[request.identifier ?? ''];
        if (request.action === 'SEARCH_QDN_RESOURCES') {
          expect(request.service).toBe('DOCUMENT');
          return doc === undefined
            ? []
            : [{ name: 'alice', identifier: request.identifier, created: 5 }];
        }
        if (request.action === 'FETCH_QDN_RESOURCE') {
          if (doc instanceof Error) throw doc;
          return doc;
        }
        throw new Error(`Unexpected ${request.action}`);
      });
    }

    it('brings in both when the name has them', async () => {
      oldNode({ SETTINGS_HASH: oldSettings, BOOKMARK_HASH: oldBookmarks });

      await expect(fetchOldBackups('alice', ops())).resolves.toEqual({
        version: 1,
        savedAt: 0,
        settings: oldSettings,
        bookmarks: oldBookmarks,
      });
    });

    it('fetches only the ones that are there', async () => {
      oldNode({ BOOKMARK_HASH: oldBookmarks });

      await expect(fetchOldBackups('alice', ops())).resolves.toMatchObject({
        settings: null,
        bookmarks: oldBookmarks,
      });
      expect(calls('FETCH_QDN_RESOURCE')).toHaveLength(1);
      expect(calls('FETCH_QDN_RESOURCE')[0].identifier).toBe('BOOKMARK_HASH');
    });

    it('finds none, fetching nothing, when the name has neither', async () => {
      oldNode({});

      await expect(fetchOldBackups('alice', ops())).resolves.toBeNull();
      expect(calls('SEARCH_QDN_RESOURCES')).toHaveLength(2);
      expect(calls('FETCH_QDN_RESOURCE')).toEqual([]);
    });

    it('passes on a failed fetch of one that is there', async () => {
      oldNode({ SETTINGS_HASH: new Error('timeout') });

      await expect(fetchOldBackups('alice', ops())).rejects.toThrow('timeout');
    });
  });
});
