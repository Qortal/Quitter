import type { QuotedPostPreview } from '../components/QuotedPostEmbed';
import type { MediaAttachment } from './postQdn';
import type { PollDraftOption, PollVoterRules, PollWeighting } from './polls';
import type { TorqPostLink } from './quitterCompat';

/** The text written under a card, when another card comes after it. */
export interface CardGap {
  id: number;
  text: string;
  /** The field's HTML, to start from when it has formatting. */
  html?: string;
}

/**
 * What a post or reply composer held when it closed, so opening it again
 * picks up where the author left off. Kept in memory for this session only:
 * the pictures and videos are files the browser holds, not text to store.
 */
export interface ComposerDraft {
  text: string;
  /** The editor's HTML, which keeps bold, lists and the like. */
  html: string;
  afterText: string;
  afterHtml: string;
  /** Text written between cards. Older drafts in tests leave it out. */
  cardGaps?: CardGap[];
  detachedEmbeds: string[];
  /** The order of the cards, photos and the rest. Older drafts leave it out. */
  blockOrder?: readonly string[];
  media: MediaAttachment[];
  plainLinks: string[];
  quotedPost: TorqPostLink | null;
  quotedPreview: QuotedPostPreview | null;
  pollOptions: PollDraftOption[] | null;
  pollAnonymous: boolean;
  pollVoteKey: string | null;
  pollEndsAt: number | null;
  pollRules: PollVoterRules | null;
  pollWeighs: PollWeighting;
  visibility: string;
  showFormatToolbar: boolean;
}

const drafts = new Map<string, ComposerDraft>();
/** How many composers are open on each draft. */
const openCounts = new Map<string, number>();
const clearedListeners = new Map<string, Set<() => void>>();
const listeners = new Set<() => void>();

function changed() {
  listeners.forEach((listener) => listener());
}

/** The draft for a new post. */
export const NEW_POST_DRAFT_KEY = 'post';

/** The draft for a reply, shared by every composer answering that post. */
export function replyDraftKey(postId: string): string {
  return `reply:${postId}`;
}

export function readComposerDraft(key: string): ComposerDraft | null {
  return drafts.get(key) || null;
}

export function hasComposerDraftContent(draft: ComposerDraft): boolean {
  return Boolean(
    draft.text.trim() ||
      draft.afterText.trim() ||
      draft.detachedEmbeds.length ||
      draft.media.length ||
      draft.pollOptions ||
      draft.quotedPost
  );
}

/** Keeps the draft, or forgets it once there is nothing in it. */
export function saveComposerDraft(key: string, draft: ComposerDraft): void {
  const had = drafts.has(key);
  if (hasComposerDraftContent(draft)) drafts.set(key, draft);
  else drafts.delete(key);
  if (had !== drafts.has(key)) changed();
}

/**
 * Forgets the draft because it went out or was thrown away, and empties
 * every composer still open on it.
 */
export function clearComposerDraft(key: string): void {
  const had = drafts.delete(key);
  clearedListeners.get(key)?.forEach((listener) => listener());
  if (had) changed();
}

/**
 * The ✕ of a composer open on the draft throws the draft away, and returns
 * it for Undo. A composer opened with content of its own (a shared photo)
 * has no draft to lose.
 */
export function discardComposerDraft(key: string): ComposerDraft | null {
  if (!openCounts.has(key)) return null;
  const draft = drafts.get(key) || null;
  clearComposerDraft(key);
  return draft;
}

/** A draft a composer's ✕ threw away, kept for a moment for Undo. */
export interface DiscardedDraft {
  key: string;
  draft: ComposerDraft;
  /** Opens its composer again, where it still can. */
  reopen?: () => void;
}

let discarded: (DiscardedDraft & { id: number }) | null = null;
let discardCount = 0;
const discardedListeners = new Set<() => void>();

function discardedChanged() {
  discardedListeners.forEach((listener) => listener());
}

/** Offers Undo for a draft just thrown away, in place of any before it. */
export function offerDraftUndo(entry: DiscardedDraft): void {
  discarded = { ...entry, id: ++discardCount };
  discardedChanged();
}

/** The draft Undo would bring back, if any. */
export function readDiscardedDraft(): (DiscardedDraft & { id: number }) | null {
  return discarded;
}

/** The moment for Undo has passed: the draft is gone. */
export function forgetDiscardedDraft(): void {
  if (!discarded) return;
  discarded = null;
  discardedChanged();
}

/**
 * Puts the draft thrown away back and opens its composer again. A draft
 * written since for the same post wins over it.
 */
export function undoDiscardedDraft(): void {
  const entry = discarded;
  if (!entry) return;
  discarded = null;
  discardedChanged();
  if (!drafts.has(entry.key)) saveComposerDraft(entry.key, entry.draft);
  entry.reopen?.();
}

export function subscribeDiscardedDraft(listener: () => void): () => void {
  discardedListeners.add(listener);
  return () => {
    discardedListeners.delete(listener);
  };
}

/**
 * Counts a composer as open on the draft until the returned function runs.
 * `onCleared` empties it when the draft is sent or thrown away elsewhere.
 */
export function openComposerDraft(
  key: string,
  onCleared: () => void
): () => void {
  openCounts.set(key, (openCounts.get(key) || 0) + 1);
  let cleared = clearedListeners.get(key);
  if (!cleared) {
    cleared = new Set();
    clearedListeners.set(key, cleared);
  }
  cleared.add(onCleared);
  changed();
  return () => {
    const left = (openCounts.get(key) || 1) - 1;
    if (left > 0) openCounts.set(key, left);
    else openCounts.delete(key);
    cleared.delete(onCleared);
    if (!cleared.size) clearedListeners.delete(key);
    changed();
  };
}

/** A draft kept with no composer open on it, so its button points it out. */
export function isComposerDraftWaiting(key: string): boolean {
  return drafts.has(key) && !openCounts.has(key);
}

export function subscribeComposerDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** For tests. */
export function resetComposerDrafts(): void {
  drafts.clear();
  openCounts.clear();
  clearedListeners.clear();
  discarded = null;
  changed();
  discardedChanged();
}
