/**
 * Every Rev one person has posted, newest first, for their profile's Revs
 * tab. One search lists them all; the list is kept for a few minutes, so
 * coming back to a profile shows it at once.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useAtomValue } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { useGlobal } from 'qapp-core';
import { revTrayEntriesAtom } from '../state/global/revs';
import { isMobileGoClient } from '../utils/qdnMemoryCache';
import type { RevDocument } from '../utils/revLayers';
import { sortRevRows } from '../utils/revOrder';
import { fetchRevDocument, searchRevRows, type RevRow } from '../utils/revQdn';

/** How long one person's list is reused before it is searched again. */
export const REV_ARCHIVE_TTL_MS = 3 * 60_000;
/** Most Revs one archive search lists. */
export const REV_ARCHIVE_LIMIT = 500;

type Lists = Parameters<typeof searchRevRows>[0];
type Operations = Parameters<typeof searchRevRows>[1];

interface ArchiveState {
  rows: RevRow[];
  /** When the last search finished; 0 before the first one. */
  fetchedAt: number;
  loading: boolean;
  error: string | null;
}

const NO_ROWS: RevRow[] = [];
const BLANK: ArchiveState = {
  rows: NO_ROWS,
  fetchedAt: 0,
  loading: true,
  error: null,
};

const archives = new Map<string, ArchiveState>();
/** The search each name is waiting on. A newer one replaces an older one. */
const searching = new Map<string, number>();
/** Deleted this visit, kept out even while a search still lists them. */
const removed = new Set<string>();
const listeners = new Set<() => void>();
let searchCount = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(name: string, patch: Partial<ArchiveState>) {
  archives.set(name, { ...(archives.get(name) ?? BLANK), ...patch });
  listeners.forEach((listener) => listener());
}

function sameRows(a: readonly RevRow[], b: readonly RevRow[]): boolean {
  return (
    a === b ||
    (a.length === b.length &&
      a.every(
        (row, index) =>
          row.identifier === b[index].identifier &&
          row.created === b[index].created &&
          row.type === b[index].type &&
          row.durationMs === b[index].durationMs &&
          row.batchId === b[index].batchId &&
          row.batchIndex === b[index].batchIndex
      ))
  );
}

async function searchArchive(
  name: string,
  lists: Lists,
  operations: Operations,
  fresh: boolean
) {
  const search = ++searchCount;
  searching.set(name, search);
  update(name, { loading: true, error: null });
  try {
    const found = await searchRevRows(lists, operations, {
      name,
      limit: REV_ARCHIVE_LIMIT,
      fresh,
    });
    if (searching.get(name) !== search) return;
    searching.delete(name);
    const kept = found.filter((row) => !removed.has(row.identifier));
    const previous = archives.get(name)?.rows ?? NO_ROWS;
    update(name, {
      // The same list keeps its identity, so the calendar and grid stay put.
      rows: sameRows(previous, kept) ? previous : kept,
      fetchedAt: Date.now(),
      loading: false,
      error: null,
    });
  } catch {
    if (searching.get(name) !== search) return;
    searching.delete(name);
    update(name, { loading: false, error: "Revs couldn't be loaded." });
  }
}

/**
 * Take a deleted Rev out of every list. The viewer can call this after it
 * deletes one, so a profile's Revs tab drops it at once.
 */
export function forgetArchivedRev(identifier: string) {
  removed.add(identifier);
  for (const [name, archive] of [...archives]) {
    if (archive.rows.some((row) => row.identifier === identifier)) {
      update(name, {
        rows: archive.rows.filter((row) => row.identifier !== identifier),
      });
    }
  }
}

/**
 * A Rev taken out by forgetArchivedRev comes back, such as when deleting it
 * didn't go through.
 */
export function restoreArchivedRev(row: RevRow) {
  if (!removed.delete(row.identifier)) return;
  const archive = archives.get(row.name);
  if (
    !archive ||
    archive.rows.some((item) => item.identifier === row.identifier)
  ) {
    return;
  }
  update(row.name, { rows: sortRevRows([...archive.rows, row], 'newest') });
}

/** The top bar may already hold Revs posted since the last search. */
function withTrayRows(rows: RevRow[], trayRows: RevRow[]): RevRow[] {
  if (!trayRows.length) return rows;
  const known = new Set(rows.map((row) => row.identifier));
  const missing = trayRows.filter(
    (row) => !known.has(row.identifier) && !removed.has(row.identifier)
  );
  if (!missing.length) return rows;
  return sortRevRows([...rows, ...missing], 'newest');
}

function sameIdentifiers(a: RevRow[], b: RevRow[]): boolean {
  return (
    a === b ||
    (a.length === b.length &&
      a.every((row, index) => row.identifier === b[index].identifier))
  );
}

export function useUserRevArchive(name: string): {
  rows: RevRow[];
  loading: boolean;
  error: string | null;
  /** Search again now, past every cache. */
  refresh: () => Promise<void>;
  /** After deleting a Rev. */
  removeRow: (identifier: string) => void;
} {
  const { lists, identifierOperations } = useGlobal();
  // Read through refs, so a new lists object does not search again.
  const listsRef = useRef(lists);
  listsRef.current = lists;
  const operationsRef = useRef(identifierOperations);
  operationsRef.current = identifierOperations;
  const ready = Boolean(name && lists && identifierOperations);

  const state = useSyncExternalStore(
    subscribe,
    () => archives.get(name) ?? BLANK
  );

  useEffect(() => {
    if (!ready || searching.has(name)) return;
    const archive = archives.get(name);
    if (
      archive &&
      !archive.error &&
      archive.fetchedAt > 0 &&
      Date.now() - archive.fetchedAt < REV_ARCHIVE_TTL_MS
    ) {
      return;
    }
    void searchArchive(
      name,
      listsRef.current as unknown as Lists,
      operationsRef.current,
      false
    );
  }, [name, ready]);

  const refresh = useCallback(async () => {
    if (!name || !listsRef.current || !operationsRef.current) return;
    await searchArchive(
      name,
      listsRef.current as unknown as Lists,
      operationsRef.current,
      true
    );
  }, [name]);

  const removeRow = useCallback(
    (identifier: string) => forgetArchivedRev(identifier),
    []
  );

  const trayAtom = useMemo(
    () =>
      selectAtom(
        revTrayEntriesAtom,
        (entries) =>
          entries.find((entry) => entry.name === name)?.revs ?? NO_ROWS,
        sameIdentifiers
      ),
    [name]
  );
  const trayRows = useAtomValue(trayAtom);
  const rows = useMemo(
    () => withTrayRows(state.rows, trayRows),
    [state.rows, trayRows]
  );

  return {
    rows,
    loading: state.loading,
    error: state.error,
    refresh,
    removeRow,
  };
}

const DOCUMENT_CACHE_LIMIT = 300;
const documents = new Map<string, RevDocument>();
const documentListeners = new Set<() => void>();
const waiting: Array<() => void> = [];
let fetching = 0;

function documentKey(row: Pick<RevRow, 'name' | 'identifier'>): string {
  return `${row.name}\n${row.identifier}`;
}

function subscribeDocuments(listener: () => void) {
  documentListeners.add(listener);
  return () => {
    documentListeners.delete(listener);
  };
}

function keepDocument(key: string, document: RevDocument) {
  documents.delete(key);
  documents.set(key, document);
  if (documents.size > DOCUMENT_CACHE_LIMIT) {
    const oldest = documents.keys().next().value;
    if (oldest !== undefined) documents.delete(oldest);
  }
  documentListeners.forEach((listener) => listener());
}

/** A Rev was edited: its tile shows it as it is now. */
export function rememberArchivedRevDocument(
  row: Pick<RevRow, 'name' | 'identifier'>,
  document: RevDocument
) {
  keepDocument(documentKey(row), document);
}

function fetchLimit(): number {
  // GO shares one WebView thread and one node connection between Q-Apps.
  return isMobileGoClient() ? 2 : 3;
}

function startWaiting() {
  while (fetching < fetchLimit() && waiting.length) {
    waiting.shift()?.();
  }
}

/**
 * Fetch a Rev's document, a few at a time. The returned function takes it
 * back out of the queue when it has not started yet.
 */
function queueRevDocument(
  row: Pick<RevRow, 'name' | 'identifier'>,
  done: (document: RevDocument | null) => void
): () => void {
  const key = documentKey(row);
  let cancelled = false;
  const start = () => {
    fetching += 1;
    Promise.resolve()
      .then(() => fetchRevDocument(row.name, row.identifier))
      .catch(() => null)
      .then((document) => {
        fetching -= 1;
        if (document) keepDocument(key, document);
        if (!cancelled) done(document);
        startWaiting();
      });
  };
  waiting.push(start);
  startWaiting();
  return () => {
    cancelled = true;
    const index = waiting.indexOf(start);
    if (index >= 0) waiting.splice(index, 1);
  };
}

/**
 * A Rev's document once `wanted`, and whether it couldn't be found (deleted,
 * or not on this node). `retry` asks again after a miss.
 */
export function useRevDocumentStatus(
  row: Pick<RevRow, 'name' | 'identifier'>,
  wanted: boolean
): { document: RevDocument | null; missing: boolean; retry: () => void } {
  const { name, identifier } = row;
  const key = documentKey(row);
  const [loaded, setLoaded] = useState<{
    key: string;
    document: RevDocument | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Read live, so an edited Rev's tile changes with it.
  const cached = useSyncExternalStore(
    subscribeDocuments,
    () => documents.get(key) ?? null
  );
  const document = cached ?? (loaded?.key === key ? loaded.document : null);
  const missing = !cached && loaded?.key === key && loaded.document === null;

  useEffect(() => {
    if (!wanted || documents.has(key)) return;
    return queueRevDocument({ name, identifier }, (result) => {
      setLoaded({ key, document: result });
    });
  }, [wanted, key, name, identifier, attempt]);

  const retry = useCallback(() => {
    setLoaded(null);
    setAttempt((count) => count + 1);
  }, []);

  return { document, missing, retry };
}

/** A Rev's document once `wanted`, such as when its tile is on screen. */
export function useArchivedRevDocument(
  row: Pick<RevRow, 'name' | 'identifier'>,
  wanted: boolean
): RevDocument | null {
  return useRevDocumentStatus(row, wanted).document;
}

/** A document already fetched for a tile, such as for deleting that Rev. */
export function peekArchivedRevDocument(
  row: Pick<RevRow, 'name' | 'identifier'>
): RevDocument | null {
  return documents.get(documentKey(row)) ?? null;
}

/** Tests. */
export function resetRevArchives() {
  archives.clear();
  searching.clear();
  removed.clear();
  documents.clear();
  documentListeners.clear();
  waiting.length = 0;
  fetching = 0;
}
