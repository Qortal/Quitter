/**
 * Torq's own copies kept on this device between opens. The node sends no
 * cache headers, so the browser keeps nothing from one open to the next.
 * One database with a store per kind of thing kept; every record has a
 * `key`. Without IndexedDB (or when it fails) nothing is kept and every call
 * still settles.
 */
const DB_NAME = 'torq-device-cache';
const DB_VERSION = 1;

export const AVATAR_STORE = 'avatars';
export const HOME_STORE = 'home';
const STORES = [AVATAR_STORE, HOME_STORE];

let opening: Promise<IDBDatabase | null> | null = null;

export function openDeviceCache(): Promise<IDBDatabase | null> {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: 'key' });
        }
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // A newer Torq in another tab needs the database: let it go.
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return opening;
}

/** Every record in a store; none when the device keeps nothing. */
export async function readAllFrom<T>(store: string): Promise<T[]> {
  const db = await openDeviceCache();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const request = db
        .transaction(store, 'readonly')
        .objectStore(store)
        .getAll();
      request.onsuccess = () => resolve((request.result as T[]) ?? []);
      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/** One record, or undefined. */
export async function readFrom<T>(
  store: string,
  key: string
): Promise<T | undefined> {
  const db = await openDeviceCache();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const request = db
        .transaction(store, 'readonly')
        .objectStore(store)
        .get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

/**
 * Removes some records and writes others in one transaction. False when
 * nothing was kept, such as a full disk.
 */
export async function writeTo(
  store: string,
  records: Array<{ key: string }>,
  removeKeys: string[] = []
): Promise<boolean> {
  const db = await openDeviceCache();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(store, 'readwrite');
      const objects = transaction.objectStore(store);
      for (const key of removeKeys) objects.delete(key);
      for (const record of records) objects.put(record);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/** Tests: drop the connection, so the next call opens the database again. */
export function resetDeviceCache(): void {
  const pending = opening;
  opening = null;
  void pending?.then((db) => db?.close());
}
