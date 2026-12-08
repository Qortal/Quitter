import { appLinksAsNames } from '../utils/appMentions';
import {
  commentMediaLabelFor,
  commentPreviewMedia,
  kindFromStoredAttachment,
  orderCommentMedia,
  type CommentMediaKind,
} from '../utils/commentPreviewMedia';
import type { PostPoll } from '../utils/polls';
import { onQdnCacheReset } from '../utils/qdnResourceSearch';
import {
  readSuperLikeReplyTag,
  type SuperLikeReplyTag,
} from '../utils/superLikes';

/** Load the reply tree for the open post, not only while the hover list is open. */
export function inlineReplyThreadEnabled(
  repliesOnPage: boolean,
  visible: boolean,
  peekOpen: boolean,
  replyCount: number
): boolean {
  return (peekOpen || (repliesOnPage && visible)) && replyCount > 0;
}

export const MAX_REPLY_THREAD_DEPTH = 4;
export const MAX_REPLY_THREAD_NODES = 30;
/**
 * How long the comments popup waits for reply text before listing the reply
 * as still loading. A reply the node has not downloaded can take a minute to
 * fail, and the other comments should not wait for it.
 */
export const REPLY_PREVIEW_BODY_WAIT_MS = 2500;
export const REPLY_FETCH_CONCURRENCY = 4;
/**
 * Waits before asking again for a reply body that did not come back. The
 * node may still be downloading it (often on mobile); the reply shows as a
 * ghost post meanwhile, and is dropped once these run out.
 */
export const REPLY_BODY_RETRY_MS = [10_000, 20_000, 40_000];
export const CONVERSATION_PAGE_SIZE = 20;
export const CONVERSATION_AUTO_EXPAND_DEPTH = 40;
export const CONVERSATION_AUTO_EXPAND_LIMIT = 500;
export const CONVERSATION_CARD_CAP = 500;

export const THREAD_FAMILY_COLORS_DARK = [
  '#8b98a5',
  '#1a8cd8',
  '#657786',
  '#4a7aa8',
] as const;

export const THREAD_FAMILY_COLORS_LIGHT = [
  '#536471',
  '#1a8cd8',
  '#8899a6',
  '#3d6f99',
] as const;

export const THREAD_FAMILY_COLORS_HUB_DARK = [
  '#989BA7',
  '#5A8FE0',
  '#6B7280',
  '#4d6fa3',
] as const;

export const THREAD_FAMILY_COLORS_HUB_LIGHT = [
  '#58606E',
  '#5A8FE0',
  '#7A8494',
  '#4d73b5',
] as const;

export function threadFamilyPalette(
  mode: 'light' | 'dark',
  uiTheme?: string
): readonly string[] {
  if (uiTheme === 'hub30') {
    return mode === 'dark'
      ? THREAD_FAMILY_COLORS_HUB_DARK
      : THREAD_FAMILY_COLORS_HUB_LIGHT;
  }
  return mode === 'dark'
    ? THREAD_FAMILY_COLORS_DARK
    : THREAD_FAMILY_COLORS_LIGHT;
}

export function threadFamilyColor(
  familyIndex: number,
  palette: readonly string[] = THREAD_FAMILY_COLORS_DARK
): string {
  const index =
    ((familyIndex % palette.length) + palette.length) % palette.length;
  return palette[index];
}

export function hexToRgba(hex: string, alpha: number): string {
  const raw = hex.replace('#', '');
  const value =
    raw.length === 3
      ? raw
          .split('')
          .map((part) => part + part)
          .join('')
      : raw;
  const n = Number.parseInt(value, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function threadFamilyFill(color: string, dark: boolean): string {
  return hexToRgba(color, dark ? 0.16 : 0.08);
}

export interface ReplyPreview {
  identifier: string;
  userName: string;
  timestamp: number;
  /** One line, for hover cards and comment previews. */
  text: string;
  /** The text as written, paragraphs and all, when it differs from `text`.
   *  A reply card shows this, so it never reads as one batch of text. */
  body?: string;
  mediaLabel?: string;
  mediaKinds?: CommentMediaKind[];
  isEncrypted: boolean;
  /** Listed on QDN, but its text has not arrived: still loading, or the node could not download it. */
  bodyState?: 'loading' | 'unavailable';
  /** The payment of the SuperLike this reply says it carries. It shows as
   *  one only when the post's checked SuperLikes include that payment. */
  superLikeSignature?: string;
  replies: ReplyPreview[];
}

export interface ReplyResourceMeta {
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number;
}

export function summarizeReplyBody(data: unknown): {
  text: string;
  body?: string;
  mediaLabel?: string;
  mediaKinds?: CommentMediaKind[];
  isEncrypted: boolean;
  superLikeSignature?: string;
} {
  const body =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : {};

  if (typeof body.encryptedContent === 'string' && body.encryptedContent) {
    return { text: '', isEncrypted: true };
  }

  const raw = typeof body.text === 'string' ? body.text : '';
  const text = appLinksAsNames(raw)
    .replace(/@\{([^}]+)\}/g, '@$1')
    .replace(/\s+/g, ' ')
    .trim();
  const preview = commentPreviewMedia(text);
  const kinds = new Set<CommentMediaKind>(preview.kinds);

  if (Array.isArray(body.images) && body.images.length > 0) kinds.add('image');
  if (Array.isArray(body.videos) && body.videos.length > 0) kinds.add('video');
  if (Array.isArray(body.gifs) && body.gifs.length > 0) kinds.add('gif');
  if (Array.isArray(body.attachments)) {
    for (const attachment of body.attachments) {
      const kind = kindFromStoredAttachment(attachment);
      if (kind) kinds.add(kind);
    }
  }

  const poll = body.poll;
  const hasPoll =
    poll &&
    typeof poll === 'object' &&
    Array.isArray((poll as { options?: unknown[] }).options) &&
    (poll as { options: unknown[] }).options.length >= 2;
  if (hasPoll) kinds.add('poll');

  const mediaKinds = orderCommentMedia(kinds);
  const mediaLabel = preview.text
    ? undefined
    : commentMediaLabelFor(mediaKinds);

  const written = raw.trim();
  const superLike = readSuperLikeReplyTag(body);
  return {
    text: preview.text,
    // Only paragraphs are worth a second copy: the one-line text loses them.
    ...(written.includes('\n') ? { body: written } : {}),
    ...(mediaLabel ? { mediaLabel } : {}),
    ...(mediaKinds.length > 0 ? { mediaKinds } : {}),
    isEncrypted: false,
    ...(superLike ? { superLikeSignature: superLike.signature } : {}),
  };
}

export async function mapPool<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];

  const results = new Array<R>(items.length);
  let next = 0;

  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index]);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker())
  );

  return results;
}

/** Resolve when the work settles or the wait runs out, whichever comes first. */
export function settleWithin(
  work: Promise<unknown>,
  ms: number
): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    work.then(done, done);
  });
}

export function sortReplyMetas(
  resources: ReplyResourceMeta[]
): ReplyResourceMeta[] {
  return [...resources].sort(
    (a, b) => (a.created || a.updated || 0) - (b.created || b.updated || 0)
  );
}

export function readReplyParentId(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const location = (data as { location?: { identifier?: unknown } }).location;
  if (!location || typeof location !== 'object') return null;
  return typeof location.identifier === 'string' && location.identifier.trim()
    ? location.identifier.trim()
    : null;
}

export function isDirectReplyTo(data: unknown, parentId: string): boolean {
  const parent = readReplyParentId(data);
  return !parent || parent === parentId;
}

export function isTopLevelConversationReply(
  data: unknown,
  rootId: string
): boolean {
  const parent = readReplyParentId(data);
  return !parent || parent === rootId;
}

export function isConversationChildOf(
  data: unknown,
  parentId: string,
  rootId: string,
  rootTopLevelIds?: Set<string>,
  identifier?: string
): boolean {
  const parent = readReplyParentId(data);
  if (parent) return parent === parentId;
  if (parentId === rootId) return true;
  if (identifier && rootTopLevelIds?.has(identifier)) return false;
  return true;
}

export function dedupeReplyMetas(
  resources: ReplyResourceMeta[]
): ReplyResourceMeta[] {
  const seen = new Set<string>();
  let anonymous = 0;
  return resources.filter((resource) => {
    const identifier = resource.identifier?.trim();
    const key = identifier || `__anon_${anonymous++}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function filterDirectChildMetas(
  metas: ReplyResourceMeta[],
  posts: Record<string, { data?: unknown }>,
  parentId: string
): ReplyResourceMeta[] {
  return dedupeReplyMetas(metas).filter((meta) => {
    const identifier = meta.identifier;
    if (!identifier || identifier === parentId) return false;
    const post = posts[identifier];
    if (!post) return true;
    return isDirectReplyTo(post.data, parentId);
  });
}

export function isNestedUnderIdentifier(
  identifier: string,
  ancestorId: string
): boolean {
  if (!identifier || !ancestorId || identifier === ancestorId) return false;
  return (
    identifier.startsWith(`${ancestorId}_`) ||
    identifier.startsWith(`${ancestorId}-`)
  );
}

export function excludeNestedSiblingMetas(
  metas: ReplyResourceMeta[]
): ReplyResourceMeta[] {
  const unique = dedupeReplyMetas(metas);
  const ids = unique
    .map((meta) => meta.identifier)
    .filter((identifier): identifier is string => Boolean(identifier));

  return unique.filter((meta) => {
    const identifier = meta.identifier;
    if (!identifier) return true;
    return !ids.some(
      (other) =>
        other !== identifier && isNestedUnderIdentifier(identifier, other)
    );
  });
}

export function refineChildMetas(
  metas: ReplyResourceMeta[],
  posts: Record<string, { data?: unknown }>,
  parentId: string
): ReplyResourceMeta[] {
  return filterDirectChildMetas(
    excludeNestedSiblingMetas(metas),
    posts,
    parentId
  );
}

export interface DescendantCountBranch {
  rawMetas?: ReplyResourceMeta[];
  metas?: ReplyResourceMeta[];
  inheritedMetas?: ReplyResourceMeta[];
  posts?: Record<string, { data?: unknown }>;
}

export interface ArrivingBranch {
  loading: boolean;
  loadingMore: boolean;
  expanded: boolean;
  bodiesLoaded: boolean;
  metas: ReplyResourceMeta[];
  posts: Record<string, unknown>;
}

/** An open branch is still searching, paging, or waiting on a reply's text. */
export function repliesStillArriving(
  branches: Record<string, ArrivingBranch | undefined>
): boolean {
  return Object.values(branches).some((branch) => {
    if (!branch) return false;
    if (branch.loading || branch.loadingMore) return true;
    if (branch.expanded && !branch.bodiesLoaded) return true;
    if (!branch.expanded || !branch.bodiesLoaded) return false;
    return branch.metas.some((meta) => {
      const id = meta.identifier;
      if (!id) return false;
      return !branch.posts[id];
    });
  });
}

/**
 * Every reply under parentId: direct replies, replies to those replies, and
 * anything nested further. The parent itself is not included.
 */
export function countDescendantReplies(
  branches: Record<string, DescendantCountBranch>,
  parentId: string,
  removedIds?: Set<string>,
  optimistic: Array<{ id: string; parentId: string; publishedId?: string }> = []
): number {
  if (!parentId) return 0;
  const seen = new Set<string>();
  const queue = [parentId];
  let total = 0;
  // A cached preview can still carry the temp id of a reply that has since
  // published. Counting both ids showed 2 comments for 1 reply.
  const retired = retiredOptimisticIds(optimistic);

  const push = (childId?: string) => {
    const id = childId?.trim();
    if (!id || id === parentId || seen.has(id) || removedIds?.has(id)) return;
    if (retired.has(id)) return;
    seen.add(id);
    queue.push(id);
    total += 1;
  };

  const addPreviewNodes = (nodes: ReplyPreview[]) => {
    for (const node of nodes) {
      const id = node.identifier?.trim();
      if (id && removedIds?.has(id)) continue;
      push(id);
      if (node.replies?.length) addPreviewNodes(node.replies);
    }
  };

  while (queue.length > 0) {
    const id = queue.shift()!;
    const branch = branches[id];
    if (branch) {
      const direct = refineChildMetas(
        mergeReplyMetas(branch.rawMetas, branch.metas, branch.inheritedMetas),
        branch.posts || {},
        id
      );
      for (const meta of direct) push(meta.identifier);
    }
    const previews = readReplyPreviews(id);
    if (previews?.length) addPreviewNodes(previews);
    for (const item of optimistic) {
      if (item.parentId === id) push(item.publishedId || item.id);
    }
  }

  return total;
}

export function mergeReplyMetas(
  ...lists: Array<ReplyResourceMeta[] | undefined>
): ReplyResourceMeta[] {
  return dedupeReplyMetas(lists.flatMap((list) => list || []));
}

export function assignRepliesByLocation(
  metas: ReplyResourceMeta[],
  posts: Record<string, { data?: unknown }>,
  searchedParentId: string
): Map<string, ReplyResourceMeta[]> {
  const buckets = new Map<string, ReplyResourceMeta[]>();
  for (const meta of metas) {
    const identifier = meta.identifier;
    const located =
      identifier && posts[identifier]
        ? readReplyParentId(posts[identifier].data)
        : null;
    const parentId = located || searchedParentId;
    const list = buckets.get(parentId);
    if (list) list.push(meta);
    else buckets.set(parentId, [meta]);
  }
  return buckets;
}

export function postsForMetas<T>(
  metas: ReplyResourceMeta[],
  posts: Record<string, T>
): Record<string, T> {
  const picked: Record<string, T> = {};
  for (const meta of metas) {
    const id = meta.identifier;
    if (id && posts[id]) picked[id] = posts[id];
  }
  return picked;
}

function optimisticIds(item: { id: string; publishedId?: string }): string[] {
  return [item.id, item.publishedId].filter((value): value is string =>
    Boolean(value)
  );
}

/** Temporary ids replaced once the reply has a published identifier. */
export function retiredOptimisticIds(
  optimistic: Array<{ id: string; publishedId?: string }>
): Set<string> {
  const retired = new Set<string>();
  for (const item of optimistic) {
    if (item.publishedId && item.publishedId !== item.id) retired.add(item.id);
  }
  return retired;
}

function withoutRetiredPreviews(
  nodes: ReplyPreview[],
  retired: Set<string>
): ReplyPreview[] {
  if (retired.size === 0) return nodes;
  return nodes
    .filter((node) => !retired.has(node.identifier))
    .map((node) => ({
      ...node,
      replies: withoutRetiredPreviews(node.replies, retired),
    }));
}

export function mergeOptimisticResources(
  resources: ReplyResourceMeta[],
  optimistic: Array<{
    id: string;
    parentId: string;
    userName: string;
    timestamp: number;
    publishedId?: string;
  }>,
  parentId: string
): ReplyResourceMeta[] {
  const existing = new Set(
    resources
      .map((resource) => resource.identifier)
      .filter((identifier): identifier is string => Boolean(identifier))
  );

  const extras = optimistic.filter((item) => {
    if (item.parentId !== parentId) return false;
    return !optimisticIds(item).some((id) => existing.has(id));
  });

  return [
    ...resources,
    ...extras.map((item) => ({
      name: item.userName,
      identifier: item.publishedId || item.id,
      created: item.timestamp,
      updated: item.timestamp,
    })),
  ];
}

function clonePreview(node: ReplyPreview): ReplyPreview {
  return {
    ...node,
    replies: node.replies.map(clonePreview),
  };
}

function toOptimisticPreview(item: {
  id: string;
  userName: string;
  text: string;
  body?: string;
  timestamp: number;
  mediaLabel?: string;
  mediaKinds?: CommentMediaKind[];
  publishedId?: string;
  superLike?: { signature: string };
}): ReplyPreview {
  return {
    identifier: item.publishedId || item.id,
    userName: item.userName,
    timestamp: item.timestamp,
    text: item.text,
    ...(item.body ? { body: item.body } : {}),
    mediaLabel: item.mediaLabel,
    ...(item.mediaKinds ? { mediaKinds: item.mediaKinds } : {}),
    isEncrypted: false,
    ...(item.superLike ? { superLikeSignature: item.superLike.signature } : {}),
    replies: [],
  };
}

function insertUnderParent(
  nodes: ReplyPreview[],
  targetParentId: string,
  preview: ReplyPreview
): boolean {
  for (const node of nodes) {
    if (node.identifier === targetParentId) {
      node.replies = [...node.replies, preview];
      return true;
    }
    if (insertUnderParent(node.replies, targetParentId, preview)) {
      return true;
    }
  }
  return false;
}

export function mergeOptimisticComments(
  comments: ReplyPreview[],
  optimistic: Array<{
    id: string;
    parentId: string;
    userName: string;
    text: string;
    timestamp: number;
    mediaLabel?: string;
    mediaKinds?: CommentMediaKind[];
    publishedId?: string;
    superLike?: { signature: string };
  }>,
  parentId: string
): ReplyPreview[] {
  const retired = retiredOptimisticIds(optimistic);
  const result = withoutRetiredPreviews(comments, retired).map(clonePreview);
  const existing = new Set<string>();
  const walk = (nodes: ReplyPreview[]) => {
    for (const node of nodes) {
      existing.add(node.identifier);
      walk(node.replies);
    }
  };
  walk(result);

  for (const item of optimistic) {
    if (optimisticIds(item).some((id) => existing.has(id))) continue;

    const preview = toOptimisticPreview(item);
    if (item.parentId === parentId) {
      result.push(preview);
      existing.add(preview.identifier);
      continue;
    }

    if (insertUnderParent(result, item.parentId, preview)) {
      existing.add(preview.identifier);
    }
  }

  return result;
}

export function shouldAutoExpandConversation(
  loadedFullCards: number,
  depth: number
): boolean {
  return (
    depth < CONVERSATION_AUTO_EXPAND_DEPTH &&
    loadedFullCards < CONVERSATION_AUTO_EXPAND_LIMIT
  );
}

export function toOptimisticConversationPost(item: {
  id: string;
  parentId: string;
  userName: string;
  text: string;
  body?: string;
  richText?: string;
  richTextAfter?: string;
  plainLinks?: string[];
  layout?: string[];
  timestamp: number;
  publishedId?: string;
  parentName?: string;
  poll?: PostPoll;
  images?: string[];
  superLike?: SuperLikeReplyTag;
}) {
  const parentName = item.parentName?.trim() || '';
  const images = (item.images || []).filter((src) => src.trim());
  return {
    qortalMetadata: {
      name: item.userName,
      identifier: item.publishedId || item.id,
      service: 'DOCUMENT',
      created: item.timestamp,
    },
    data: {
      // The text as written: `text` is the one-line preview.
      text: item.body || item.text,
      name: item.userName,
      timestamp: item.timestamp,
      ...(item.richText?.trim() ? { richText: item.richText } : {}),
      ...(item.richTextAfter?.trim()
        ? { richTextAfter: item.richTextAfter }
        : {}),
      ...(item.plainLinks?.length ? { plainLinks: item.plainLinks } : {}),
      ...(item.layout?.length ? { layout: item.layout } : {}),
      ...(item.poll ? { poll: item.poll } : {}),
      ...(images.length > 0 ? { images: images.map((src) => ({ src })) } : {}),
      ...(item.superLike ? { superLike: item.superLike } : {}),
      location: {
        identifier: item.parentId,
        service: 'DOCUMENT',
        ...(parentName ? { name: parentName } : {}),
      },
    },
  };
}

export interface LoadedReplyBranch {
  metas: ReplyResourceMeta[];
  inheritedMetas: ReplyResourceMeta[];
  posts: Record<
    string,
    {
      data?: unknown;
      qortalMetadata?: { name?: string; created?: number };
    }
  >;
  bodiesLoaded: boolean;
}

/** Build the hover preview from replies the conversation has already loaded. */
export function replyPreviewsFromBranches(
  branches: Record<string, LoadedReplyBranch>,
  parentId: string,
  visited = new Set<string>()
): ReplyPreview[] | null {
  const branch = branches[parentId];
  if (!branch?.bodiesLoaded) return null;

  const previews: ReplyPreview[] = [];
  for (const meta of excludeNestedSiblingMetas(
    mergeReplyMetas(branch.metas, branch.inheritedMetas)
  )) {
    const identifier = meta.identifier?.trim();
    const post = identifier ? branch.posts[identifier] : undefined;
    const userName =
      meta.name?.trim() || post?.qortalMetadata?.name?.trim() || '';
    if (!identifier || !userName || visited.has(identifier)) continue;
    visited.add(identifier);
    const summary = summarizeReplyBody(post?.data);
    const child = branches[identifier];
    const replies = child?.bodiesLoaded
      ? (replyPreviewsFromBranches(branches, identifier, visited) ?? [])
      : [];
    previews.push({
      identifier,
      userName,
      timestamp:
        meta.updated || meta.created || post?.qortalMetadata?.created || 0,
      text: summary.text,
      ...(summary.body ? { body: summary.body } : {}),
      mediaLabel: summary.mediaLabel,
      ...(summary.mediaKinds ? { mediaKinds: summary.mediaKinds } : {}),
      isEncrypted: summary.isEncrypted,
      ...(summary.superLikeSignature
        ? { superLikeSignature: summary.superLikeSignature }
        : {}),
      replies,
    });
  }
  return previews;
}

const replyPreviewCache = new Map<string, ReplyPreview[]>();
const completePreviewParents = new Set<string>();
let replyPreviewVersion = 0;
const replyPreviewListeners = new Set<() => void>();

export function isCompleteReplyPreviewList(
  comments: ReplyPreview[] | undefined,
  parentId: string
): boolean {
  return comments != null && completePreviewParents.has(parentId);
}

function sameReplyPreviews(
  left: ReplyPreview[],
  right: ReplyPreview[]
): boolean {
  if (left.length !== right.length) return false;
  return left.every((item, index) => {
    const other = right[index];
    return (
      item.identifier === other.identifier &&
      item.text === other.text &&
      item.body === other.body &&
      item.userName === other.userName &&
      item.bodyState === other.bodyState &&
      item.mediaLabel === other.mediaLabel &&
      item.isEncrypted === other.isEncrypted &&
      item.superLikeSignature === other.superLikeSignature &&
      (item.mediaKinds || []).join() === (other.mediaKinds || []).join() &&
      sameReplyPreviews(item.replies, other.replies)
    );
  });
}

export function replyBodyText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const text = (data as { text?: unknown }).text;
  return typeof text === 'string' ? text.trim() : '';
}

/** A reply card the viewer can actually read: text, media, a poll, or a lock. */
export function replyHasVisibleContent(data: unknown): boolean {
  if (replyBodyText(data)) return true;
  const summary = summarizeReplyBody(data);
  return Boolean(
    summary.isEncrypted || summary.mediaLabel || summary.mediaKinds?.length
  );
}

/** Keep a hover comment that already has text when a later list is still empty. */
export function mergeReplyPreviewLists(
  previous: ReplyPreview[] | undefined,
  incoming: ReplyPreview[]
): ReplyPreview[] {
  const next = incoming.map(clonePreview);
  if (!previous?.length) return next;
  const byId = new Map<string, ReplyPreview>();
  for (const item of previous) byId.set(item.identifier, item);
  for (const item of next) {
    const prior = byId.get(item.identifier);
    if (!prior) {
      byId.set(item.identifier, item);
      continue;
    }
    const priorText = prior.text?.trim() || '';
    const nextText = item.text?.trim() || '';
    const chosen = nextText.length >= priorText.length ? item : prior;
    byId.set(item.identifier, {
      ...chosen,
      text: nextText.length >= priorText.length ? item.text : prior.text,
      mediaLabel: item.mediaLabel || prior.mediaLabel,
      ...(item.mediaKinds?.length
        ? { mediaKinds: item.mediaKinds }
        : prior.mediaKinds
          ? { mediaKinds: prior.mediaKinds }
          : {}),
      // Text that arrived from either side wins over a reply still loading.
      bodyState: item.bodyState && prior.bodyState ? item.bodyState : undefined,
      replies: mergeReplyPreviewLists(prior.replies, item.replies),
    });
  }
  const seen = new Set<string>();
  const ordered: ReplyPreview[] = [];
  for (const item of [...next, ...previous]) {
    if (!item.identifier || seen.has(item.identifier)) continue;
    seen.add(item.identifier);
    const merged = byId.get(item.identifier);
    if (merged) ordered.push(merged);
  }
  return ordered;
}

export function rememberReplyPreviews(
  parentId: string,
  comments: ReplyPreview[],
  complete = false
) {
  if (!parentId) return;
  const wasComplete = completePreviewParents.has(parentId);
  const previous = replyPreviewCache.get(parentId);
  const merged = mergeReplyPreviewLists(previous, comments);
  const nowComplete = complete || wasComplete;
  if (nowComplete) completePreviewParents.add(parentId);
  if (
    previous &&
    sameReplyPreviews(previous, merged) &&
    wasComplete === nowComplete
  ) {
    return;
  }
  replyPreviewCache.set(parentId, merged);
  replyPreviewVersion += 1;
  replyPreviewListeners.forEach((listener) => listener());
}

/** Store a hover thread, including each nested reply under its own parent. */
export function rememberReplyPreviewTree(
  parentId: string,
  comments: ReplyPreview[],
  complete = false
) {
  if (!parentId) return;
  let changed = false;
  const visit = (id: string, nodes: ReplyPreview[], markComplete: boolean) => {
    const wasComplete = completePreviewParents.has(id);
    const previous = replyPreviewCache.get(id);
    const merged = mergeReplyPreviewLists(previous, nodes);
    const nowComplete = markComplete || wasComplete;
    if (nowComplete) completePreviewParents.add(id);
    if (
      !previous ||
      !sameReplyPreviews(previous, merged) ||
      wasComplete !== nowComplete
    ) {
      replyPreviewCache.set(id, merged);
      changed = true;
    }
    for (const node of merged) {
      if (node.replies.length > 0) {
        visit(node.identifier, node.replies, markComplete);
      }
    }
  };
  visit(parentId, comments, complete);
  if (!changed) return;
  replyPreviewVersion += 1;
  replyPreviewListeners.forEach((listener) => listener());
}

function previewTreeHasRetired(
  nodes: ReplyPreview[],
  retired: Set<string>
): boolean {
  for (const node of nodes) {
    if (
      retired.has(node.identifier) ||
      previewTreeHasRetired(node.replies, retired)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Branch snapshots merge into the preview cache and keep older rows.
 * A temp id from the reply just sent has to be removed after that merge,
 * or it stays on screen next to the published reply.
 */
export function stripRetiredReplyPreviews(retired: Set<string>) {
  if (retired.size === 0) return;
  let changed = false;
  for (const [parentId, previews] of replyPreviewCache) {
    if (!previewTreeHasRetired(previews, retired)) continue;
    replyPreviewCache.set(parentId, withoutRetiredPreviews(previews, retired));
    changed = true;
  }
  if (!changed) return;
  replyPreviewVersion += 1;
  replyPreviewListeners.forEach((listener) => listener());
}

/**
 * Fill in, or drop, a reply the comments popup listed under parentId before
 * its text arrived. Every cached copy changes: the parent's own list and the
 * trees above it.
 */
export function patchReplyPreview(
  parentId: string,
  replyId: string,
  patch: Partial<
    Pick<
      ReplyPreview,
      'text' | 'mediaLabel' | 'mediaKinds' | 'isEncrypted' | 'bodyState'
    >
  > | null
) {
  if (!parentId || !replyId) return;
  const update = (nodes: ReplyPreview[], ownerId: string): ReplyPreview[] => {
    let touched = false;
    const next = nodes.flatMap((node) => {
      if (ownerId === parentId && node.identifier === replyId) {
        touched = true;
        return patch ? [{ ...node, ...patch }] : [];
      }
      const replies = update(node.replies, node.identifier);
      if (replies === node.replies) return [node];
      touched = true;
      return [{ ...node, replies }];
    });
    return touched ? next : nodes;
  };
  let changed = false;
  for (const [id, previews] of replyPreviewCache) {
    const next = update(previews, id);
    if (next === previews) continue;
    replyPreviewCache.set(id, next);
    changed = true;
  }
  if (!changed) return;
  replyPreviewVersion += 1;
  replyPreviewListeners.forEach((listener) => listener());
}

/** Replies under rootId whose text the node could not download, with their parents. */
export function unavailableReplyPreviews(
  rootId: string
): Array<{ parentId: string; reply: ReplyPreview }> {
  const found: Array<{ parentId: string; reply: ReplyPreview }> = [];
  const walk = (parentId: string, nodes: ReplyPreview[]) => {
    for (const node of nodes) {
      if (node.bodyState === 'unavailable') {
        found.push({ parentId, reply: node });
      }
      walk(node.identifier, node.replies);
    }
  };
  walk(rootId, readReplyPreviews(rootId) || []);
  return found;
}

/** Keep a reply the viewer just published on the hover card without skipping the real fetch. */
export function rememberOptimisticReplies(
  parentId: string,
  items: Array<{
    id: string;
    parentId: string;
    userName: string;
    text: string;
    timestamp: number;
    publishedId?: string;
    mediaLabel?: string;
    mediaKinds?: ReplyPreview['mediaKinds'];
  }>
) {
  const mine = items.filter(
    (item) =>
      item.parentId === parentId &&
      item.userName &&
      (item.text.trim() ||
        item.mediaLabel ||
        (item.mediaKinds && item.mediaKinds.length > 0))
  );
  if (!mine.length) return;
  const retired = retiredOptimisticIds(mine);
  if (retired.size > 0) stripRetiredReplyPreviews(retired);
  rememberReplyPreviews(
    parentId,
    mine.map((item) => ({
      identifier: item.publishedId || item.id,
      userName: item.userName,
      timestamp: item.timestamp,
      text: item.text,
      ...(item.mediaLabel ? { mediaLabel: item.mediaLabel } : {}),
      ...(item.mediaKinds ? { mediaKinds: item.mediaKinds } : {}),
      isEncrypted: false,
      replies: [],
    })),
    false
  );
}

const PREVIEW_BODY = Symbol.for('torq.replyPreviewBody');

export function isReplyPreviewBody(data: unknown): boolean {
  return Boolean(
    data && typeof data === 'object' && PREVIEW_BODY in (data as object)
  );
}

/** A listed reply whose body has not come back yet. */
export function pendingReplyBody(): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  Object.defineProperty(data, PREVIEW_BODY, { value: true });
  return data;
}

/** A stand-in with nothing to show yet: the thread draws a ghost post for it. */
export function isPendingReplyBody(data: unknown): boolean {
  return isReplyPreviewBody(data) && !replyHasVisibleContent(data);
}

export function previewReplyBody(
  text: string,
  parentId: string
): Record<string, unknown> {
  const data: Record<string, unknown> = {
    text,
    location: { identifier: parentId, name: '', service: 'DOCUMENT' },
  };
  Object.defineProperty(data, PREVIEW_BODY, { value: true });
  return data;
}

export interface SeededReplyPost {
  qortalMetadata: {
    name: string;
    identifier: string;
    service: 'DOCUMENT';
    created: number;
    updated?: number;
  };
  data: Record<string, unknown>;
}

/** A comment the hover card already loaded, shaped like a conversation post. */
export function seededReplyPost(
  preview: ReplyPreview,
  parentId: string,
  cachedBody?: unknown
): SeededReplyPost {
  const cached =
    cachedBody &&
    typeof cachedBody === 'object' &&
    !isReplyPreviewBody(cachedBody)
      ? { ...(cachedBody as Record<string, unknown>) }
      : null;
  const written = preview.body || preview.text;
  const data = cached || previewReplyBody(written, parentId);
  if (!replyBodyText(data) && written.trim()) {
    data.text = written;
  }
  if (!readReplyParentId(data)) {
    data.location = { identifier: parentId, name: '', service: 'DOCUMENT' };
  }
  return {
    qortalMetadata: {
      name: preview.userName,
      identifier: preview.identifier,
      service: 'DOCUMENT',
      created: preview.timestamp || Date.now(),
    },
    data,
  };
}

export function recognizedReplyCount(
  parentId: string,
  optimistic: Array<{
    id: string;
    parentId: string;
    publishedId?: string;
  }> = [],
  removedIds?: Set<string>
): number {
  const retired = retiredOptimisticIds(optimistic);
  const ids = new Set<string>();
  for (const preview of readReplyPreviews(parentId) || []) {
    if (
      preview.identifier &&
      !retired.has(preview.identifier) &&
      !removedIds?.has(preview.identifier)
    ) {
      ids.add(preview.identifier);
    }
  }
  for (const item of optimistic) {
    if (item.parentId !== parentId) continue;
    const identifier = item.publishedId || item.id;
    if (identifier && !removedIds?.has(identifier)) ids.add(identifier);
  }
  return ids.size;
}

type OverlayPost = {
  qortalMetadata: { identifier: string };
  data?: unknown;
};

/** Show hover text and just-published replies in the thread before their bodies return. */
export function overlayRecognizedReplies<T extends OverlayPost>(
  posts: T[],
  parentId: string,
  optimistic: Array<{
    id: string;
    parentId: string;
    userName: string;
    text: string;
    body?: string;
    richText?: string;
    richTextAfter?: string;
    plainLinks?: string[];
    timestamp: number;
    publishedId?: string;
    parentName?: string;
    mediaLabel?: string;
    poll?: PostPoll;
    images?: string[];
  }> = []
): T[] {
  const next = posts.slice();
  const indexById = new Map<string, number>();
  next.forEach((post, index) => {
    const identifier = post.qortalMetadata.identifier;
    if (identifier) indexById.set(identifier, index);
  });
  let changed = false;
  const place = (
    identifier: string,
    text: string,
    post: T,
    replacesPreview = false
  ) => {
    if (!identifier || !text.trim()) return;
    const existingIndex = indexById.get(identifier);
    if (existingIndex == null) {
      indexById.set(identifier, next.length);
      next.push(post);
      changed = true;
      return;
    }
    const current = next[existingIndex].data;
    if (
      !replyHasVisibleContent(current) ||
      (replacesPreview && isReplyPreviewBody(current))
    ) {
      next[existingIndex] = post;
      changed = true;
    }
  };

  const retired = retiredOptimisticIds(optimistic);
  for (const preview of readReplyPreviews(parentId) || []) {
    if (
      !preview.identifier ||
      !preview.userName ||
      retired.has(preview.identifier) ||
      !previewShowsInThread(preview)
    ) {
      continue;
    }
    place(
      preview.identifier,
      preview.text.trim() || preview.mediaLabel || 'reply',
      seededReplyPost(preview, parentId) as unknown as T
    );
  }
  // The reply just sent carries its images, formatting, and poll. A
  // text-only stand-in from the hover list gives way to it; a fetched body
  // does not.
  for (const item of optimistic) {
    if (item.parentId !== parentId) continue;
    place(
      item.publishedId || item.id,
      item.text || item.mediaLabel || (item.poll ? 'poll' : ''),
      toOptimisticConversationPost(item) as unknown as T,
      true
    );
  }
  return changed ? next : posts;
}

type SeedBranch = {
  rawMetas: ReplyResourceMeta[];
  inheritedMetas: ReplyResourceMeta[];
  metas: ReplyResourceMeta[];
  posts: Record<string, { data?: unknown }>;
};

/**
 * Put comments the hover card already fetched onto the conversation branches
 * so the thread can show them without waiting for another search.
 */
export function seedBranchesFromReplyPreviews<T extends SeedBranch>(
  branches: Record<string, T>,
  emptyBranch: (parentId: string) => T,
  parentId: string,
  previews: ReplyPreview[],
  cachedBody?: (preview: ReplyPreview) => unknown
): Record<string, T> {
  if (!parentId || previews.length === 0) return branches;
  let next = branches;

  const apply = (id: string, nodes: ReplyPreview[]) => {
    if (nodes.length === 0) return;
    const branch = next[id] || emptyBranch(id);
    let posts = branch.posts;
    let metas = branch.metas;
    let rawMetas = branch.rawMetas;
    let changed = false;

    for (const preview of nodes) {
      if (!preview.identifier || !preview.userName) continue;
      const seeded = seededReplyPost(preview, id, cachedBody?.(preview));
      const existing = posts[preview.identifier];
      const existingFull = Boolean(
        existing && !isReplyPreviewBody(existing.data)
      );
      const existingText = replyBodyText(existing?.data);
      const incomingText = replyBodyText(seeded.data);
      const keepExisting = Boolean(
        existing &&
          ((existingFull && (existingText || !incomingText)) ||
            (existingText &&
              (!incomingText || existingText === incomingText)) ||
            (!existingText && !incomingText))
      );
      if (!keepExisting) {
        if (posts === branch.posts) posts = { ...posts };
        posts[preview.identifier] = seeded as unknown as T['posts'][string];
        changed = true;
      }
      if (!metas.some((meta) => meta.identifier === preview.identifier)) {
        const meta: ReplyResourceMeta = {
          identifier: preview.identifier,
          name: preview.userName,
          created: preview.timestamp,
          updated: preview.timestamp,
        };
        metas = [...metas, meta];
        rawMetas = mergeReplyMetas(rawMetas, [meta]);
        changed = true;
      }
    }

    if (changed) {
      if (next === branches) next = { ...branches };
      next[id] = { ...branch, posts, metas, rawMetas };
    }

    for (const preview of nodes) {
      if (preview.replies.length > 0)
        apply(preview.identifier, preview.replies);
    }
  };

  apply(parentId, previews);
  return next;
}

export function readReplyPreviews(
  parentId: string
): ReplyPreview[] | undefined {
  return replyPreviewCache.get(parentId);
}

/** A hover reply should open in the thread even when it has no text yet. */
export function previewShowsInThread(preview: {
  text?: string;
  mediaLabel?: string;
  isEncrypted?: boolean;
  replies?: unknown[];
}): boolean {
  return Boolean(
    preview.text?.trim() ||
      preview.mediaLabel ||
      preview.isEncrypted ||
      (preview.replies && preview.replies.length > 0)
  );
}

export function directPreviewIds(parentId: string): string[] {
  return (readReplyPreviews(parentId) || [])
    .filter((preview) => preview.identifier && previewShowsInThread(preview))
    .map((preview) => preview.identifier);
}

function directPreviewParentId(childId: string): string | null {
  for (const [parentId, previews] of replyPreviewCache) {
    if (parentId === childId) continue;
    if (previews.some((preview) => preview.identifier === childId))
      return parentId;
  }
  return null;
}

/** Parents of a hover reply, outermost first, using the tree the popup already loaded. */
export function expandParentsForPreview(replyId: string): string[] {
  if (!replyId) return [];
  const parents: string[] = [];
  const seen = new Set<string>([replyId]);
  let current = directPreviewParentId(replyId);
  while (current && !seen.has(current)) {
    seen.add(current);
    parents.push(current);
    current = directPreviewParentId(current);
  }
  return parents.reverse();
}

export function resetReplyPreviewCache() {
  if (replyPreviewCache.size === 0 && completePreviewParents.size === 0) return;
  replyPreviewCache.clear();
  completePreviewParents.clear();
  replyPreviewVersion += 1;
  replyPreviewListeners.forEach((listener) => listener());
}

export function subscribeReplyPreviews(listener: () => void): () => void {
  replyPreviewListeners.add(listener);
  return () => {
    replyPreviewListeners.delete(listener);
  };
}

export function replyPreviewVersionSnapshot(): number {
  return replyPreviewVersion;
}

onQdnCacheReset(resetReplyPreviewCache);
