import { ENTITY_REPLY, ENTITY_REPLY_PRIVATE } from '../constants/qdn';
import { readSubscriptionsEnabled } from '../state/global/settings';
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

type IdentifierOperations = {
  buildSearchPrefix: (
    entityType: string,
    parentId: string
  ) => Promise<string | null | undefined>;
};

type Lists = {
  fetchResourcesResultsOnly: (
    params: Record<string, unknown>
  ) => Promise<unknown[]>;
};

export function replyEntityType(groupId?: number): string {
  return readSubscriptionsEnabled() && groupId
    ? ENTITY_REPLY_PRIVATE
    : ENTITY_REPLY;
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
    keepLatestReplyVersions(Array.isArray(response) ? response : [])
  );
}

function replyVersionTime(meta: ReplyResourceMeta): number {
  return meta.updated || meta.created || 0;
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

type ReplyListEntry = {
  promise: Promise<ReplyResourceMeta[]>;
  value?: ReplyResourceMeta[];
};

const fullReplyLists = new Map<string, ReplyListEntry>();

function replyListKey(entityType: string, parentId: string) {
  return `${entityType}:${parentId}`;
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
  const existing = fullReplyLists.get(cacheKey);
  if (existing) return existing.promise;

  const entry: ReplyListEntry = {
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
      const sorted = sortReplyMetas(collected);
      const metas =
        sorted.length > CONVERSATION_AUTO_EXPAND_LIMIT
          ? sorted.slice(sorted.length - CONVERSATION_AUTO_EXPAND_LIMIT)
          : sorted;
      // An empty first search must not stick for the session. A busy node
      // or a prefix that was not ready yet would hide replies hover already
      // found, and every later open would trust that empty list.
      if (metas.length === 0) {
        fullReplyLists.delete(cacheKey);
      } else {
        entry.value = metas;
      }
      return metas;
    })(),
  };
  entry.promise = entry.promise.catch((error) => {
    fullReplyLists.delete(cacheKey);
    throw error;
  });
  fullReplyLists.set(cacheKey, entry);
  return entry.promise;
}

export function readCachedReplyChildren(
  entityType: string,
  parentId: string
): ReplyResourceMeta[] | undefined {
  return fullReplyLists.get(replyListKey(entityType, parentId))?.value;
}

export function pendingCachedReplyChildren(
  entityType: string,
  parentId: string
): Promise<ReplyResourceMeta[]> | undefined {
  const entry = fullReplyLists.get(replyListKey(entityType, parentId));
  if (!entry || entry.value) return undefined;
  return entry.promise;
}
