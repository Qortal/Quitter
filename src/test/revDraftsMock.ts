/**
 * An in-memory stand-in for utils/revDrafts, for component tests:
 *
 *   vi.mock('../../utils/revDrafts', () =>
 *     import('../../test/revDraftsMock').then((m) => m.revDraftsModuleMock())
 *   );
 *
 * Writes land at once (an autosave's `schedule` saves straight away), so
 * tests need no timers. Summaries notify like the real module. Loading acts
 * like the real loader: edits come back normalized (layers sorted by z,
 * bad strokes dropped), files come back as new File objects, photo layers
 * without a kept picture are left off and counted, and a draft that
 * couldn't be read is left alone until a load reads it.
 */
import { vi } from 'vitest';
import { normalizeRevDraftEdit } from '../utils/revDraftEdit';
import type {
  LoadedRevDraft,
  RevDraft,
  RevDraftAutosave,
  RevDraftFileResult,
  RevDraftFiles,
  RevDraftLoadError,
  RevDraftSummary,
} from '../utils/revDrafts';

const drafts = new Map<string, RevDraft>();
const files = new Map<string, RevDraftFiles>();
const summaries = new Map<string, RevDraftSummary | null>();
const listeners = new Set<() => void>();
const generations = new Map<string, number>();
const locked = new Map<string, RevDraftLoadError['error']>();
const droppedFiles = new Set<string>();
const fileWrites = new Map<string, Set<Promise<RevDraftFileResult>>>();
let supported = true;
let failNext: Exclude<RevDraftFileResult, 'saved'> | null = null;
let failNextLoad: RevDraftLoadError['error'] | null = null;
let held: Promise<void> | null = null;
let idCounter = 0;

const fileKey = (name: string, revId: string) => `${name}\u001f${revId}`;
const photoKey = (name: string, revId: string, layerId: string) =>
  `${fileKey(name, revId)}\u001e${layerId}`;
/** Photo layers' pictures, by photoKey. */
const photos = new Map<string, File>();
const generationOf = (name: string) => generations.get(name) ?? 0;

function setSummary(name: string, summary: RevDraftSummary | null) {
  summaries.set(name, summary);
  listeners.forEach((listener) => listener());
}

function summaryOf(draft: RevDraft | undefined): RevDraftSummary | null {
  return draft?.revs.length
    ? { count: draft.revs.length, updatedAt: draft.updatedAt }
    : null;
}

function removeDraft(name: string) {
  drafts.delete(name);
  for (const store of [files, photos]) {
    for (const key of [...store.keys()]) {
      if (key.startsWith(fileKey(name, ''))) store.delete(key);
    }
  }
  setSummary(name, null);
}

/** A Rev's photo pictures go with it. */
function dropPhotos(name: string, revId: string) {
  for (const key of [...photos.keys()]) {
    if (key.startsWith(`${fileKey(name, revId)}\u001e`)) photos.delete(key);
  }
}

function save(draft: RevDraft, generation?: number): boolean {
  if (!supported || !draft.name || locked.has(draft.name)) return false;
  if (generation !== undefined && generation !== generationOf(draft.name)) {
    return false;
  }
  // Like the real one: an empty draft drops its record, never its files.
  if (!draft.revs.length) {
    drafts.delete(draft.name);
    setSummary(draft.name, null);
    return true;
  }
  drafts.set(draft.name, structuredClone(draft));
  setSummary(draft.name, summaryOf(draft));
  return true;
}

/** A copy, as the real store's read gives, with the name and type kept. */
function restoredFiles(
  kept: RevDraftFiles,
  item: RevDraft['revs'][number]
): RevDraftFiles {
  const { file, still } = kept;
  return {
    file: new File([file], file.name || item.media.fileName || 'rev', {
      type: file.type || item.media.mimeType,
    }),
    still: still ? new Blob([still], { type: still.type }) : null,
  };
}

/** Like the real one: Revs without files are left out, counted, and forgotten. */
async function load(
  name: string
): Promise<LoadedRevDraft | RevDraftLoadError | null> {
  if (!supported || !name) return null;
  await Promise.all(fileWrites.get(name) ?? []);
  if (failNextLoad) {
    const error = failNextLoad;
    failNextLoad = null;
    locked.set(name, error);
    return { error };
  }
  // Read at last: saves from while it was locked are dropped.
  if (locked.delete(name)) generations.set(name, generationOf(name) + 1);
  const draft = drafts.get(name);
  if (!draft) return null;
  const found = new Map<string, RevDraftFiles>();
  const revs: RevDraft['revs'] = [];
  const kept: number[] = [];
  let missingPhotos = 0;
  for (const [index, item] of draft.revs.entries()) {
    const stored = files.get(fileKey(name, item.id));
    if (!stored) continue;
    const copy = structuredClone(item);
    const edit = normalizeRevDraftEdit(copy.edit);
    // Photo layers come back with their pictures, or are left off.
    const pictures = new Map<string, File>();
    const layers = edit.layers.filter((layer) => {
      if (layer.type !== 'image') return true;
      const picture = photos.get(photoKey(name, item.id, layer.id));
      if (picture) {
        pictures.set(
          layer.id,
          new File([picture], picture.name || 'rev-photo', {
            type: picture.type,
          })
        );
      }
      return Boolean(picture);
    });
    missingPhotos += edit.layers.length - layers.length;
    const restored = restoredFiles(stored, item);
    found.set(item.id, { ...restored, photos: pictures });
    revs.push({
      ...copy,
      media: { ...copy.media, size: restored.file.size },
      edit: { ...edit, layers },
    });
    kept.push(index);
  }
  const missing = draft.revs.length - revs.length;
  // The Rev being edited, else the next one kept, else the last.
  const activeAt = kept.findIndex((index) => index >= draft.active);
  const restored: RevDraft = {
    ...structuredClone(draft),
    revs,
    active: activeAt >= 0 ? activeAt : Math.max(revs.length - 1, 0),
  };
  if (!revs.length) removeDraft(name);
  else if (missing || missingPhotos) save(restored);
  if (!revs.length && !missing) return null;
  return { draft: restored, files: found, missing, missingPhotos };
}

/** Runs `keep` unless the write would be refused or dropped meanwhile. */
async function putFiles(
  name: string,
  revId: string,
  keep: () => void
): Promise<RevDraftFileResult> {
  if (!supported || !name || !revId || locked.has(name)) return 'failed';
  if (failNext) {
    const result = failNext;
    failNext = null;
    return result;
  }
  const generation = generationOf(name);
  await held;
  // Like the real one: a clear or removal meanwhile means it isn't kept.
  if (
    locked.has(name) ||
    generation !== generationOf(name) ||
    droppedFiles.has(fileKey(name, revId))
  ) {
    return 'failed';
  }
  keep();
  return 'saved';
}

/** Tracked, so a load waits for it as the real one does. */
function tracked(
  name: string,
  writing: Promise<RevDraftFileResult>
): Promise<RevDraftFileResult> {
  const running = fileWrites.get(name) ?? new Set();
  fileWrites.set(name, running);
  running.add(writing);
  void writing.then(() => running.delete(writing));
  return writing;
}

/** Every export of utils/revDrafts, in memory. */
export function revDraftsModuleMock(): typeof import('../utils/revDrafts') {
  return {
    REV_DRAFT_SAVE_DELAY_MS: 400,
    revDraftsSupported: vi.fn(() => supported),
    newRevDraftId: vi.fn(() => {
      idCounter += 1;
      return `rmock${idCounter}`;
    }),
    loadRevDraft: vi.fn(load),
    saveRevDraft: vi.fn(
      async (draft: RevDraft, options: { generation?: number } = {}) =>
        save(draft, options.generation)
    ),
    putRevDraftFiles: vi.fn(
      (
        name: string,
        revId: string,
        { file, still }: RevDraftFiles
      ): Promise<RevDraftFileResult> =>
        tracked(
          name,
          putFiles(name, revId, () =>
            files.set(fileKey(name, revId), { file, still })
          )
        )
    ),
    putRevDraftPhoto: vi.fn(
      (
        name: string,
        revId: string,
        layerId: string,
        file: File
      ): Promise<RevDraftFileResult> =>
        layerId
          ? tracked(
              name,
              putFiles(name, revId, () =>
                photos.set(photoKey(name, revId, layerId), file)
              )
            )
          : Promise.resolve('failed')
    ),
    deleteRevDraftFiles: vi.fn(async (name: string, revId: string) => {
      droppedFiles.add(fileKey(name, revId));
      if (locked.has(name)) return;
      files.delete(fileKey(name, revId));
      dropPhotos(name, revId);
    }),
    clearRevDraft: vi.fn(async (name: string) => {
      if (locked.has(name)) return;
      generations.set(name, generationOf(name) + 1);
      removeDraft(name);
    }),
    createRevDraftAutosave: vi.fn(
      (
        name: string,
        options: { onResult?: (saved: boolean) => void } = {}
      ): RevDraftAutosave => ({
        schedule: vi.fn((draft: RevDraft) => {
          const saved = save({ ...draft, name });
          void Promise.resolve().then(() => options.onResult?.(saved));
        }),
        flush: vi.fn(async () => undefined),
        cancel: vi.fn(),
      })
    ),
    getRevDraftSummary: vi.fn((name: string) =>
      name ? summaries.get(name) : null
    ),
    subscribeRevDraftSummaries: vi.fn((listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
    loadRevDraftSummary: vi.fn(async (name: string) => {
      const summary = supported ? summaryOf(drafts.get(name)) : null;
      setSummary(name, summary);
      return summary;
    }),
    resetRevDraftsForTests: vi.fn(async () => resetRevDraftsMock()),
  };
}

/**
 * A draft already on this device, with its Revs' files by Rev id. A Rev's
 * `photos` are its photo layers' pictures, by layer id.
 */
export function seedRevDraftMock(
  draft: RevDraft,
  revFiles: Record<string, RevDraftFiles>
) {
  for (const [revId, value] of Object.entries(revFiles)) {
    files.set(fileKey(draft.name, revId), {
      file: value.file,
      still: value.still,
    });
    for (const [layerId, file] of value.photos ?? []) {
      photos.set(photoKey(draft.name, revId, layerId), file);
    }
  }
  drafts.set(draft.name, structuredClone(draft));
  setSummary(draft.name, summaryOf(draft));
}

/** The photo pictures kept for a Rev of the name's draft, by layer id. */
export function peekRevDraftPhotosMock(
  name: string,
  revId: string
): Map<string, File> {
  const prefix = `${fileKey(name, revId)}\u001e`;
  return new Map(
    [...photos]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, file]) => [key.slice(prefix.length), file])
  );
}

/** What the name's draft holds now, or null. */
export function peekRevDraftMock(name: string): RevDraft | null {
  const draft = drafts.get(name);
  return draft ? structuredClone(draft) : null;
}

/** The next putRevDraftFiles gives this instead of saving. */
export function failNextRevDraftFile(result: 'quota' | 'failed') {
  failNext = result;
}

/**
 * The next loadRevDraft can't read the draft: it gives `{ error }`, and
 * the name is then left alone (saves, file writes, and clears refused)
 * until a later load reads it, as the real module does.
 */
export function failNextRevDraftLoad(error: RevDraftLoadError['error']) {
  failNextLoad = error;
}

/**
 * File writes wait, as a big video's does, until the returned function is
 * called. A load waits for them too.
 */
export function holdRevDraftFiles(): () => void {
  let resolveHold!: () => void;
  const hold = new Promise<void>((resolve) => {
    resolveHold = resolve;
  });
  held = hold;
  return () => {
    if (held === hold) held = null;
    resolveHold();
  };
}

/** As on a device that can't keep drafts (no IndexedDB). */
export function setRevDraftsSupportedMock(value: boolean) {
  supported = value;
}

export function resetRevDraftsMock() {
  drafts.clear();
  files.clear();
  photos.clear();
  summaries.clear();
  generations.clear();
  locked.clear();
  droppedFiles.clear();
  fileWrites.clear();
  supported = true;
  failNext = null;
  failNextLoad = null;
  held = null;
  idCounter = 0;
  listeners.forEach((listener) => listener());
}
