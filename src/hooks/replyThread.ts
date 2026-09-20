export const MAX_REPLY_THREAD_DEPTH = 4;
export const MAX_REPLY_THREAD_NODES = 30;
export const REPLY_FETCH_CONCURRENCY = 4;

export interface ReplyPreview {
  identifier: string;
  userName: string;
  timestamp: number;
  text: string;
  mediaLabel?: string;
  isEncrypted: boolean;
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
  mediaLabel?: string;
  isEncrypted: boolean;
} {
  const body = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};

  if (typeof body.encryptedContent === 'string' && body.encryptedContent) {
    return { text: '', isEncrypted: true };
  }

  const raw = typeof body.text === 'string' ? body.text : '';
  const text = raw
    .replace(/@\{([^}]+)\}/g, '@$1')
    .replace(/\s+/g, ' ')
    .trim();

  const hasImages = Array.isArray(body.images) && body.images.length > 0;
  const hasVideos = Array.isArray(body.videos) && body.videos.length > 0;

  if (text) {
    return { text, isEncrypted: false };
  }

  const poll = body.poll;
  const hasPoll =
    poll &&
    typeof poll === 'object' &&
    Array.isArray((poll as { options?: unknown[] }).options) &&
    ((poll as { options: unknown[] }).options.length >= 2);

  if (hasImages && hasVideos) {
    return { text: '', mediaLabel: 'Shared media', isEncrypted: false };
  }
  if (hasImages) {
    return { text: '', mediaLabel: 'Shared a photo', isEncrypted: false };
  }
  if (hasVideos) {
    return { text: '', mediaLabel: 'Shared a video', isEncrypted: false };
  }
  if (hasPoll) {
    return { text: '', mediaLabel: 'Started a poll', isEncrypted: false };
  }

  return { text: '', isEncrypted: false };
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

export function sortReplyMetas(resources: ReplyResourceMeta[]): ReplyResourceMeta[] {
  return [...resources].sort(
    (a, b) => (a.created || a.updated || 0) - (b.created || b.updated || 0)
  );
}

function optimisticIds(item: {
  id: string;
  publishedId?: string;
}): string[] {
  return [item.id, item.publishedId].filter((value): value is string =>
    Boolean(value)
  );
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
  timestamp: number;
  mediaLabel?: string;
  publishedId?: string;
}): ReplyPreview {
  return {
    identifier: item.publishedId || item.id,
    userName: item.userName,
    timestamp: item.timestamp,
    text: item.text,
    mediaLabel: item.mediaLabel,
    isEncrypted: false,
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
    publishedId?: string;
  }>,
  parentId: string
): ReplyPreview[] {
  const result = comments.map(clonePreview);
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
