export type ReplyLocation = {
  name: string;
  identifier: string;
  service: string;
};

export type AncestryNode = {
  name: string;
  identifier: string;
  data?: unknown;
  resource?: {
    data?: unknown;
    qortalMetadata?: {
      name?: string;
      identifier?: string;
      service?: string;
      created?: number;
      updated?: number;
    };
  };
};

export type ReplyAncestry = {
  root: AncestryNode;
  chain: AncestryNode[];
  focusId: string | null;
  expandParentIds: string[];
};

type FetchPublish = (ref: {
  name: string;
  service: string;
  identifier: string;
}) => Promise<{
  hasResource?: boolean | null;
  resource?: AncestryNode['resource'] | null;
} | null>;

export type PinnedConversationReply = {
  parentId: string;
  post: ReturnType<typeof ancestryToPost>;
};

const ancestryNodeCache = new Map<string, AncestryNode>();
const ancestryWalkInflight = new Map<string, Promise<ReplyAncestry | null>>();
const pinnedReplies = new Map<string, PinnedConversationReply>();

export function resetReplyAncestryCache() {
  ancestryNodeCache.clear();
  ancestryWalkInflight.clear();
  pinnedReplies.clear();
}

/** Keep a post the viewer already has so opening its thread does not fetch it again. */
export function rememberAncestryNode(node: AncestryNode) {
  if (!node.name || !node.identifier) return;
  if (node.data === undefined && !node.resource) return;
  const key = cacheKey(node.name, node.identifier);
  const existing = ancestryNodeCache.get(key);
  if (existing?.data !== undefined && node.data === undefined) return;
  ancestryNodeCache.set(key, existing ? { ...existing, ...node } : node);
}

export function pinAncestryReplies(ancestry: ReplyAncestry) {
  for (let index = 1; index < ancestry.chain.length; index += 1) {
    const parent = ancestry.chain[index - 1];
    const node = ancestry.chain[index];
    const post = ancestryToPost(node);
    const identifier = post.qortalMetadata.identifier;
    if (!identifier || !parent.identifier) continue;
    pinnedReplies.set(identifier, { parentId: parent.identifier, post });
  }
}

export function pinnedPostsForParent(parentId: string): PinnedConversationReply[] {
  const pins: PinnedConversationReply[] = [];
  for (const pin of pinnedReplies.values()) {
    if (pin.parentId === parentId) pins.push(pin);
  }
  return pins;
}

export function allPinnedConversationPosts(): PinnedConversationReply[] {
  return [...pinnedReplies.values()];
}

export function readReplyLocation(data: unknown): ReplyLocation | null {
  if (!data || typeof data !== 'object') return null;
  const location = (data as { location?: unknown }).location;
  if (!location || typeof location !== 'object') return null;

  const identifier =
    typeof (location as { identifier?: unknown }).identifier === 'string'
      ? (location as { identifier: string }).identifier.trim()
      : '';
  const name =
    typeof (location as { name?: unknown }).name === 'string'
      ? (location as { name: string }).name.trim()
      : '';
  if (!identifier || !name) return null;

  const service =
    typeof (location as { service?: unknown }).service === 'string' &&
    (location as { service: string }).service.trim()
      ? (location as { service: string }).service.trim()
      : 'DOCUMENT';

  return { name, identifier, service };
}

function cacheKey(name: string, identifier: string) {
  return `${name}::${identifier}`;
}

function fromPublish(
  name: string,
  identifier: string,
  resource?: AncestryNode['resource'] | null
): AncestryNode {
  return {
    name: resource?.qortalMetadata?.name || name,
    identifier: resource?.qortalMetadata?.identifier || identifier,
    data: resource?.data,
    resource: resource || undefined,
  };
}

async function loadAncestryNode(
  name: string,
  identifier: string,
  fetchPublish: FetchPublish,
  seeded?: AncestryNode
): Promise<AncestryNode | null> {
  const key = cacheKey(name, identifier);
  const cached = ancestryNodeCache.get(key);
  if (cached) return cached;
  if (seeded?.data !== undefined || seeded?.resource) {
    ancestryNodeCache.set(key, seeded);
    return seeded;
  }

  const published = await fetchPublish({
    name,
    identifier,
    service: 'DOCUMENT',
  });
  if (published?.hasResource === false || !published?.resource) {
    return null;
  }

  const node = fromPublish(name, identifier, published.resource);
  ancestryNodeCache.set(key, node);
  return node;
}

export function expandParentIdsFromChain(chainIds: string[]): string[] {
  if (chainIds.length === 0) return [];
  if (chainIds.length === 1) return chainIds;
  return chainIds.slice(0, -1);
}

function ancestryFromChain(startNode: AncestryNode, chain: AncestryNode[]): ReplyAncestry {
  const focusId = readReplyLocation(startNode.data) ? startNode.identifier : null;
  return {
    root: chain[0],
    chain,
    focusId,
    expandParentIds: expandParentIdsFromChain(chain.map((node) => node.identifier)),
  };
}

export function peekReplyAncestry(
  name: string,
  identifier: string,
  maxHops = 20
): ReplyAncestry | null {
  if (!name || !identifier) return null;
  const start = ancestryNodeCache.get(cacheKey(name, identifier));
  if (!start) return null;

  const upward: AncestryNode[] = [start];
  const visited = new Set<string>([start.identifier]);
  let current = start;

  while (upward.length < maxHops) {
    const location = readReplyLocation(current.data);
    if (!location || visited.has(location.identifier)) break;
    const parent = ancestryNodeCache.get(cacheKey(location.name, location.identifier));
    if (!parent) return null;
    upward.push(parent);
    visited.add(parent.identifier);
    current = parent;
  }

  return ancestryFromChain(start, [...upward].reverse());
}

/** The post the viewer already has, even when its parent is still unknown. */
export function peekOpenedAncestry(
  name: string,
  identifier: string
): ReplyAncestry | null {
  const full = peekReplyAncestry(name, identifier);
  if (full) return full;
  if (!name || !identifier) return null;
  const start = ancestryNodeCache.get(cacheKey(name, identifier));
  if (!start) return null;
  return ancestryFromChain(start, [start]);
}

export async function walkReplyAncestry(
  start: AncestryNode,
  fetchPublish: FetchPublish,
  options?: { maxHops?: number; onProgress?: (ancestry: ReplyAncestry) => void }
): Promise<ReplyAncestry | null> {
  const key = cacheKey(start.name, start.identifier);
  const pending = ancestryWalkInflight.get(key);
  if (pending) return pending;

  const request = walkReplyAncestryOnce(start, fetchPublish, options).finally(() => {
    ancestryWalkInflight.delete(key);
  });
  ancestryWalkInflight.set(key, request);
  return request;
}

async function walkReplyAncestryOnce(
  start: AncestryNode,
  fetchPublish: FetchPublish,
  options?: { maxHops?: number; onProgress?: (ancestry: ReplyAncestry) => void }
): Promise<ReplyAncestry | null> {
  const maxHops = options?.maxHops ?? 20;
  const startNode = await loadAncestryNode(
    start.name,
    start.identifier,
    fetchPublish,
    start.data !== undefined || start.resource ? start : undefined
  );
  if (!startNode) return null;

  const upward: AncestryNode[] = [startNode];
  const visited = new Set<string>([startNode.identifier]);
  let current = startNode;
  const publish = () => {
    const ancestry = ancestryFromChain(startNode, [...upward].reverse());
    pinAncestryReplies(ancestry);
    options?.onProgress?.(ancestry);
    return ancestry;
  };

  // The opened post can render before a hidden ancestor finishes loading.
  publish();

  while (upward.length < maxHops) {
    const location = readReplyLocation(current.data);
    if (!location || visited.has(location.identifier)) break;

    const parent = await loadAncestryNode(
      location.name,
      location.identifier,
      fetchPublish
    );
    if (!parent) break;

    upward.push(parent);
    visited.add(parent.identifier);
    current = parent;
    publish();
  }

  return ancestryFromChain(startNode, [...upward].reverse());
}

export function ancestryToPost(node: AncestryNode) {
  return {
    qortalMetadata: {
      name: node.resource?.qortalMetadata?.name || node.name,
      identifier: node.resource?.qortalMetadata?.identifier || node.identifier,
      service: node.resource?.qortalMetadata?.service || 'DOCUMENT',
      created: node.resource?.qortalMetadata?.created,
      updated: node.resource?.qortalMetadata?.updated,
    },
    data: (node.data && typeof node.data === 'object' ? node.data : {}) as Record<
      string,
      unknown
    >,
  };
}
