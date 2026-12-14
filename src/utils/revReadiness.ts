/**
 * Background fetching for Revs. A Rev counts as ready once its document,
 * poster, photo or video, drawing, and the photos stuck on it are all on
 * this node, so a tap plays it at once.
 * Revs that never arrive are given up on after a few tries, so one broken Rev
 * cannot keep a person out of the top bar.
 */
import { isMobileGoClient } from './qdnMemoryCache';
import { waitForQdnResource } from './qdnAttachments';
import { fetchRevDocument, type RevRow } from './revQdn';
import type { RevDocument } from './revLayers';

export interface ReadyRev {
  row: RevRow;
  document: RevDocument;
}

/** A download waiting for its turn. */
interface Job {
  start: () => void;
  /** To be watched next: in line ahead of the background fetches. */
  soon?: boolean;
  /** Started past the limit, for someone waiting to watch it. */
  extra?: boolean;
  /** Someone is waiting to watch it: calling off the background leaves it be. */
  watched?: boolean;
  /** Its photo or video is being waited for: letting go doesn't stop it. */
  files?: boolean;
  /** Nobody wants it any more: it stops, and doesn't count as a failed try. */
  released?: boolean;
  /** Ends the waits for its files when the background is called off. */
  abort: AbortController;
}

/** How far a download's photo or video has come, 0 to 100, and who asks. */
interface Progress {
  percent: number;
  listeners: Set<(percent: number) => void>;
}

type Entry =
  | {
      state: 'loading';
      promise: Promise<ReadyRev | null>;
      job: Job;
      progress: Progress;
    }
  | { state: 'ready'; rev: ReadyRev }
  | { state: 'failed'; attempts: number; retryAt: number };

export interface PrepareRevOptions {
  /**
   * Someone is waiting to watch it: it starts at once instead of queueing
   * behind the background fetches.
   */
  urgent?: boolean;
  /**
   * It is likely to be watched next: it goes ahead of the background
   * fetches in line, but still waits for a place.
   */
  soon?: boolean;
  /** How far the photo or video has come down so far, 0 to 100. */
  onProgress?: (percent: number) => void;
  /** Its document, when the caller has it already: not fetched again. */
  document?: RevDocument | null;
}

export const REV_FETCH_ATTEMPTS = 3;
const RETRY_AFTER_MS = 2 * 60_000;
const POSTER_TIMEOUT_MS = 90_000;
// A Rev's video can be up to 100 MB; the node keeps downloading meanwhile.
const MEDIA_TIMEOUT_MS = 5 * 60_000;
/** Statuses that mean the file will not arrive. */
const GIVE_UP_ON = ['NOT_PUBLISHED', 'BUILD_FAILED', 'UNSUPPORTED', 'BLOCKED'];

const entries = new Map<string, Entry>();
let running = 0;
const waiting: Job[] = [];

function fetchLimit(): number {
  // GO shares one WebView thread and one node connection between Q-Apps.
  return isMobileGoClient() ? 2 : 4;
}

function startWaiting() {
  while (running < fetchLimit() && waiting.length) {
    // Counted now, so nothing else takes its place before it resumes.
    running += 1;
    waiting.shift()?.start();
  }
}

/** Into line: one to be watched soon goes after the others like it. */
function enqueue(job: Job) {
  const at = job.soon ? waiting.findIndex((other) => !other.soon) : -1;
  if (at < 0) waiting.push(job);
  else waiting.splice(at, 0, job);
}

/**
 * Background downloads take turns. An urgent one starts at once, past the
 * limit: a background download can take minutes, and someone is looking at
 * a spinner meanwhile.
 */
async function inTurn<T>(
  job: Job,
  urgent: boolean,
  work: () => Promise<T>
): Promise<T> {
  if (running < fetchLimit()) {
    running += 1;
  } else if (urgent) {
    job.extra = true;
    running += 1;
  } else {
    await new Promise<void>((resolve) => {
      job.start = resolve;
      enqueue(job);
    });
  }
  try {
    return await work();
  } finally {
    running -= 1;
    startWaiting();
  }
}

/** A download still waiting for its turn starts at once. */
function hurry(job: Job) {
  const at = waiting.indexOf(job);
  if (at < 0) return;
  waiting.splice(at, 1);
  job.extra = true;
  running += 1;
  job.start();
}

/** A download still waiting moves up, ahead of the background ones. */
function moveUp(job: Job) {
  const at = waiting.indexOf(job);
  if (at < 0 || job.soon) return;
  waiting.splice(at, 1);
  job.soon = true;
  enqueue(job);
}

async function download(
  row: RevRow,
  job: Job,
  onProgress: (percent: number) => void,
  known: RevDocument | null
): Promise<ReadyRev | null> {
  // Called off while it waited for its turn.
  if (job.released) return null;
  const document = known ?? (await fetchRevDocument(row.name, row.identifier));
  if (!document || job.released) return null;
  job.files = true;
  const { signal } = job.abort;
  // The poster, the drawing, and the photos stuck on the Rev are small.
  const picture = (identifier: string) =>
    waitForQdnResource(row.name, 'IMAGE', identifier, {
      timeoutMs: POSTER_TIMEOUT_MS,
      giveUpOn: GIVE_UP_ON,
      signal,
    });
  const [poster, media, drawing, ...photos] = await Promise.all([
    picture(document.poster.identifier),
    waitForQdnResource(
      row.name,
      document.media.service,
      document.media.identifier,
      {
        timeoutMs: MEDIA_TIMEOUT_MS,
        giveUpOn: GIVE_UP_ON,
        onProgress: ({ percent }) => onProgress(percent),
        signal,
      }
    ),
    document.drawing
      ? picture(document.drawing.identifier)
      : Promise.resolve(true),
    ...document.layers.flatMap((layer) =>
      layer.type === 'image' ? [picture(layer.identifier)] : []
    ),
  ]);
  return poster && media && drawing && photos.every(Boolean)
    ? { row, document }
    : null;
}

/** A Rev already fetched in full, or null. */
export function peekReadyRev(identifier: string): ReadyRev | null {
  const entry = entries.get(identifier);
  return entry?.state === 'ready' ? entry.rev : null;
}

/** This Rev failed every try and is no longer waited for. */
export function revGaveUp(identifier: string): boolean {
  const entry = entries.get(identifier);
  return entry?.state === 'failed' && entry.attempts >= REV_FETCH_ATTEMPTS;
}

/**
 * Fetch a Rev in full in the background. Resolves with it once everything is
 * on this node, or null when it failed this time (it is tried again later).
 */
export function prepareRev(
  row: RevRow,
  {
    urgent = false,
    soon = false,
    onProgress,
    document = null,
  }: PrepareRevOptions = {}
): Promise<ReadyRev | null> {
  const existing = entries.get(row.identifier);
  if (existing?.state === 'ready') return Promise.resolve(existing.rev);
  if (existing?.state === 'loading') {
    if (urgent) {
      existing.job.watched = true;
      hurry(existing.job);
    } else if (soon) moveUp(existing.job);
    if (onProgress) {
      existing.progress.listeners.add(onProgress);
      if (existing.progress.percent) onProgress(existing.progress.percent);
    }
    return existing.promise;
  }
  // Someone waiting to watch it gets a fresh try, even after the background
  // gave up on it: their tap is worth another look.
  if (
    existing?.state === 'failed' &&
    !urgent &&
    (existing.attempts >= REV_FETCH_ATTEMPTS || Date.now() < existing.retryAt)
  ) {
    return Promise.resolve(null);
  }

  const attempts = existing?.state === 'failed' ? existing.attempts : 0;
  const fail = () => {
    entries.set(row.identifier, {
      state: 'failed',
      attempts: attempts + 1,
      retryAt: Date.now() + RETRY_AFTER_MS,
    });
    return null;
  };
  const job: Job = {
    start: () => undefined,
    soon,
    watched: urgent,
    abort: new AbortController(),
  };
  const progress: Progress = { percent: 0, listeners: new Set() };
  if (onProgress) progress.listeners.add(onProgress);
  const report = (percent: number) => {
    progress.percent = percent;
    progress.listeners.forEach((listener) => listener(percent));
  };
  const promise = inTurn(job, urgent, () =>
    download(row, job, report, document)
  )
    .catch(() => null)
    .then((rev) => {
      // Let go: its entry is gone already, and it is fetched again in turn.
      if (job.released) return null;
      if (!rev) return fail();
      entries.set(row.identifier, { state: 'ready', rev });
      return rev;
    });
  entries.set(row.identifier, {
    state: 'loading',
    promise,
    job,
    progress,
  });
  return promise;
}

/** After a delete, or when a Rev should be fetched again from scratch. */
export function forgetRev(identifier: string) {
  entries.delete(identifier);
}

/**
 * Nobody waits to watch this Rev any more (the viewer moved on, or closed).
 * Started past the limit for them, it stops once its document is in rather
 * than wait for its photo or video, so skipping through Revs doesn't pile up
 * downloads; it is fetched again later, in turn. One already waiting for its
 * files carries on, as background work.
 */
export function releaseRev(identifier: string) {
  const entry = entries.get(identifier);
  if (entry?.state !== 'loading') return;
  const { job } = entry;
  job.watched = false;
  if (!job.extra || job.files) return;
  job.released = true;
  entries.delete(identifier);
}

/**
 * Calls off every download nobody is waiting to watch, such as when Revs are
 * turned off or the account changes. Waits for files stop at once; one still
 * fetching its document stops when that comes; those in line never start.
 * Each resolves null without counting as a failed try, so it is fetched
 * afresh when next asked for.
 */
export function cancelAllRevDownloads() {
  for (const [identifier, entry] of entries) {
    if (entry.state !== 'loading' || entry.job.watched) continue;
    entry.job.released = true;
    entry.job.abort.abort();
    entries.delete(identifier);
  }
  // Each takes a place as if its turn had come, and gives it back at once.
  for (const job of waiting.splice(0)) {
    job.released = true;
    running += 1;
    job.start();
  }
}

/** Tests. */
export function resetRevReadiness() {
  entries.clear();
  running = 0;
  waiting.length = 0;
}
