import { atom } from 'jotai';

export interface OptimisticReply {
  id: string;
  parentId: string;
  userName: string;
  text: string;
  timestamp: number;
  mediaLabel?: string;
  publishedId?: string;
}

export const optimisticRepliesAtom = atom<OptimisticReply[]>([]);

export function createOptimisticReply(input: {
  parentId: string;
  userName: string;
  text: string;
  media?: Array<{ type: string }>;
  poll?: { options?: unknown[] } | null;
}): OptimisticReply {
  const media = input.media || [];
  const hasImages = media.some((item) => item.type === 'image');
  const hasVideos = media.some((item) => item.type === 'video');
  const hasGifs = media.some((item) => item.type === 'gif');
  const hasPoll = Array.isArray(input.poll?.options) && input.poll.options.length >= 2;
  const text = input.text
    .replace(/@\{([^}]+)\}/g, '@$1')
    .replace(/\s+/g, ' ')
    .trim();

  let mediaLabel: string | undefined;
  if (!text) {
    if (hasPoll) mediaLabel = 'Started a poll';
    else if ((hasImages || hasGifs) && hasVideos) mediaLabel = 'Shared media';
    else if (hasImages) mediaLabel = 'Shared a photo';
    else if (hasGifs) mediaLabel = 'Shared a GIF';
    else if (hasVideos) mediaLabel = 'Shared a video';
  }

  const timestamp = Date.now();
  return {
    id: `optimistic-${input.parentId}-${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    parentId: input.parentId,
    userName: input.userName,
    text,
    timestamp,
    mediaLabel,
  };
}

export function addOptimisticReply(
  list: OptimisticReply[],
  reply: OptimisticReply
): OptimisticReply[] {
  return [...list, reply];
}

export function confirmOptimisticReply(
  list: OptimisticReply[],
  id: string,
  publishedId: string
): OptimisticReply[] {
  return list.map((item) =>
    item.id === id ? { ...item, publishedId } : item
  );
}

export function removeOptimisticReply(
  list: OptimisticReply[],
  id: string
): OptimisticReply[] {
  return list.filter((item) => item.id !== id);
}
