import { ENTITY_REPLY, ENTITY_REPLY_PRIVATE } from '../constants/qdn';
import {
  CONVERSATION_AUTO_EXPAND_LIMIT,
  sortReplyMetas,
  type ReplyResourceMeta,
} from '../hooks/replyThread';
import { includingHiddenPublishers } from './hiddenFeed';
import {
  QDN_SEARCH_PAGE,
  cachedSearchPrefix,
  onQdnCacheReset,
  searchQdnResources,
} from './qdnResourceSearch';
import { qdnSearchTtlMs } from './qdnMemoryCache';
import type { QdnSearchLists } from './qappTypes';
import {
  carriedSubjectOf,
  hasNoTqc1Replies,
  knowsConversationOf,
  rememberReplyChildren,
  tqc1RepliesUnder,
} from './tqc1Replies';

type IdentifierOperations = {
  buildSearchPrefix: (
    entityType: string,
    parentId: string
  ) => Promise<string | null | undefined>;
};

type Lists = QdnSearchLists;

/** Replies to a private group post are encrypted too, whatever Settings say. */
export function replyEntityType(groupId?: number): string {
  return groupId ? ENTITY_REPLY_PRIVATE : ENTITY_REPLY;
}

export async function listReplyChildren(params: {
  identifierOperations: IdentifierOperations;
  lists: Lists;
  parentId: string;
  groupId?: number;
  entityType?: string;
  limit?: number;
  offset?: number;
  reverse?: boolean;
  priority?: boolean;
}): Promise<ReplyResourceMeta[]> {
  const {
    identifierOperations,
    lists,
    parentId,
    groupId,
    limit = QDN_SEARCH_PAGE,
    offset = 0,
    reverse = false,
    priority = false,
  } = params;

  if (!parentId || !identifierOperations) return [];

  const entityType = params.entityType || replyEntityType(groupId);
  const prefix = await cachedSearchPrefix(
    identifierOperations,
    entityType,
    parentId
  );
  if (!prefix) return [];

  const response = await includingHiddenPublishers(() =>
    searchQdnResources(
      lists,
      {
        service: 'DOCUMENT',
        identifier: prefix,
        prefix: true,
        limit,
        // Quitter reply lists use mode ALL. Core LATEST keeps one DOCUMENT per name.
        mode: 'ALL',
        ...(offset > 0 ? { offset } : {}),
        // Newest first, so a capped search still includes the tail of a long thread.
        ...(reverse ? { reverse: true } : {}),
      },
      { priority }
    )
  );

  return sortReplyMetas(
    keepLatestReplyVersions(
      repliesUnderPrefix(Array.isArray(response) ? response : [], prefix)
    )
  );
}

function replyVersionTime(meta: ReplyResourceMeta): number {
  return meta.updated || meta.created || 0;
}

function replyResourceIdentifier(resource: ReplyResourceMeta): string {
  const direct = resource.identifier?.trim();
  if (direct) return direct;
  const nested = (resource as { qortalMetadata?: { identifier?: string } })
    .qortalMetadata?.identifier;
  return typeof nested === 'string' ? nested.trim() : '';
}

/** Built reply identifiers end with the identifier-builder version, such as -v1. */
function isBuiltReplyIdentifier(identifier: string): boolean {
  return /-v\d+$/.test(identifier);
}

/**
 * A built reply identifier starts with the search prefix of its immediate parent.
 * Right after a reply to a reply is published, QDN search can still return that
 * nested reply with the post's results. It does not belong on the post, and a
 * few minutes later the same search no longer includes it.
 */
export function repliesUnderPrefix(
  resources: ReplyResourceMeta[],
  prefix: string
): ReplyResourceMeta[] {
  if (!prefix) return resources;
  return resources.flatMap((resource) => {
    const identifier = replyResourceIdentifier(resource);
    const normalized =
      identifier && resource.identifier !== identifier
        ? [{ ...resource, identifier }]
        : [resource];
    if (
      identifier &&
      isBuiltReplyIdentifier(identifier) &&
      !identifier.startsWith(prefix)
    ) {
      return [];
    }
    return normalized;
  });
}

/** mode ALL can return older publishes of the same reply. Keep the newest. */
export function keepLatestReplyVersions(
  resources: ReplyResourceMeta[]
): ReplyResourceMeta[] {
  const byId = new Map<string, ReplyResourceMeta>();
  const anonymous: ReplyResourceMeta[] = [];
  for (const resource of resources) {
    const identifier = resource.identifier?.trim();
    if (!identifier) {
      anonymous.push(resource);
      continue;
    }
    const existing = byId.get(identifier);
    if (!existing || replyVersionTime(resource) >= replyVersionTime(existing)) {
      byId.set(identifier, resource);
    }
  }
  return [...byId.values(), ...anonymous];
}

const keepNewest = (metas: ReplyResourceMeta[]) =>
  metas.length > CONVERSATION_AUTO_EXPAND_LIMIT
    ? metas.slice(metas.length - CONVERSATION_AUTO_EXPAND_LIMIT)
    : metas;

/**
 * A post's replies with the Torq Standard comments that answer it
 * (utils/tqc1Replies), in time order. Group posts have none: their replies
 * are encrypted, which comments can't be.
 */
export async function withStandardReplies(
  parentId: string,
  metas: ReplyResourceMeta[],
  groupId?: number
): Promise<ReplyResourceMeta[]> {
  if (groupId) return metas;
  rememberReplyChildren(parentId, metas);
  if (!knowsConversationOf(parentId)) return metas;
  let comments: ReplyResourceMeta[] = [];
  try {
    comments = await tqc1RepliesUnder(parentId);
  } catch {
    return metas;
  }
  if (comments.length === 0) return metas;
  return keepNewest(
    sortReplyMetas(keepLatestReplyVersions([...metas, ...comments]))
  );
}

type ReplyListEntry = {
  promise: Promise<ReplyResourceMeta[]>;
  value?: ReplyResourceMeta[];
  /**
   * When the next reader searches again. Others keep replying, so no list
   * holds for the whole session. A search still running has none.
   */
  expires?: number;
  /** The parent's own search, which a feed-wide search does not replace. */
  own?: boolean;
  /**
   * The conversation the parent carried when the list was made: a post
   * whose body turns out to carry one is listed again, with it.
   */
  carried: string;
};

const fullReplyLists = new Map<string, ReplyListEntry>();

function replyListKey(entityType: string, parentId: string) {
  return `${entityType}:${parentId}`;
}

function liveReplyList(
  entityType: string,
  parentId: string
): ReplyListEntry | undefined {
  const key = replyListKey(entityType, parentId);
  const entry = fullReplyLists.get(key);
  if (
    entry &&
    ((entry.expires !== undefined && entry.expires <= Date.now()) ||
      entry.carried !== carriedSubjectOf(parentId))
  ) {
    fullReplyLists.delete(key);
    return undefined;
  }
  return entry;
}

/**
 * Seed one parent's reply list from a search known to hold all of its
 * replies, such as every reply made since the parent was posted. An empty
 * list is kept too, so a reply with no replies costs no search. A list the
 * parent's own search loaded, or is loading, wins until it expires.
 */
export function primeReplyChildren(
  entityType: string,
  parentId: string,
  metas: ReplyResourceMeta[],
  expires: number
) {
  if (!parentId) return;
  const key = replyListKey(entityType, parentId);
  const existing = liveReplyList(entityType, parentId);
  if (existing?.own) return;
  const carried = carriedSubjectOf(parentId);
  const value = keepNewest(sortReplyMetas(metas));
  if (entityType === ENTITY_REPLY) rememberReplyChildren(parentId, value);
  if (
    entityType === ENTITY_REPLY &&
    knowsConversationOf(parentId) &&
    !hasNoTqc1Replies(parentId)
  ) {
    // Its comments join the list before anyone reads it.
    const entry = { expires, carried } as ReplyListEntry;
    entry.promise = withStandardReplies(parentId, value).then((merged) => {
      if (fullReplyLists.get(key) === entry) entry.value = merged;
      return merged;
    });
    fullReplyLists.set(key, entry);
    return;
  }
  fullReplyLists.set(key, {
    promise: Promise.resolve(value),
    value,
    expires,
    carried,
  });
}

onQdnCacheReset(() => {
  fullReplyLists.clear();
});

function replyMetaKey(meta: ReplyResourceMeta, index: number) {
  const identifier = meta.identifier?.trim();
  if (identifier) return identifier;
  return `${meta.name || ''}:${meta.created || 0}:${meta.updated || 0}:${index}`;
}

/**
 * A search page is complete when it is short or not aligned to the page size.
 * qapp-core stops an unlimited search after the first response, so a full page
 * of 20 is not the whole thread.
 */
function replyPageIsComplete(page: ReplyResourceMeta[], requested: number) {
  return page.length === 0 || page.length % requested !== 0;
}

/** One shared reply list per parent. Pages until the thread tail is included. */
export function loadCachedReplyChildren(params: {
  identifierOperations: IdentifierOperations;
  lists: Lists;
  parentId: string;
  groupId?: number;
  entityType?: string;
  priority?: boolean;
}): Promise<ReplyResourceMeta[]> {
  const entityType = params.entityType || replyEntityType(params.groupId);
  const cacheKey = replyListKey(entityType, params.parentId);
  const existing = liveReplyList(entityType, params.parentId);
  if (existing) return existing.promise;

  const entry = {
    own: true,
    carried: carriedSubjectOf(params.parentId),
  } as ReplyListEntry;
  Object.assign(entry, {
    promise: (async () => {
      const seen = new Set<string>();
      const collected: ReplyResourceMeta[] = [];
      let offset = 0;
      let guard = 0;
      while (collected.length < CONVERSATION_AUTO_EXPAND_LIMIT && guard < 40) {
        guard += 1;
        const page = await listReplyChildren({
          identifierOperations: params.identifierOperations,
          lists: params.lists,
          parentId: params.parentId,
          groupId: params.groupId,
          entityType,
          limit: QDN_SEARCH_PAGE,
          offset,
          reverse: true,
          priority: params.priority !== false,
        });
        let added = 0;
        for (const meta of page) {
          const key = replyMetaKey(meta, collected.length);
          if (seen.has(key)) continue;
          seen.add(key);
          collected.push(meta);
          added += 1;
        }
        if (replyPageIsComplete(page, QDN_SEARCH_PAGE) || added === 0) break;
        offset += page.length;
      }
      const metas = await withStandardReplies(
        params.parentId,
        keepNewest(sortReplyMetas(collected)),
        params.groupId
      );
      // An empty search is not kept at all. A busy node or a prefix that was
      // not ready yet would hide replies hover already found, and every open
      // until it expired would trust that empty list.
      if (metas.length === 0) {
        if (fullReplyLists.get(cacheKey) === entry) {
          fullReplyLists.delete(cacheKey);
        }
      } else {
        entry.value = metas;
        entry.expires = Date.now() + qdnSearchTtlMs();
      }
      return metas;
    })(),
  });
  entry.promise = entry.promise.catch((error) => {
    if (fullReplyLists.get(cacheKey) === entry) fullReplyLists.delete(cacheKey);
    throw error;
  });
  fullReplyLists.set(cacheKey, entry);
  return entry.promise;
}

export function readCachedReplyChildren(
  entityType: string,
  parentId: string
): ReplyResourceMeta[] | undefined {
  return liveReplyList(entityType, parentId)?.value;
}

export function pendingCachedReplyChildren(
  entityType: string,
  parentId: string
): Promise<ReplyResourceMeta[]> | undefined {
  const entry = liveReplyList(entityType, parentId);
  if (!entry || entry.value) return undefined;
  return entry.promise;
}
