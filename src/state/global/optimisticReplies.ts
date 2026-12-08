import { atom } from 'jotai';
import { appLinksAsNames } from '../../utils/appMentions';
import type { PostPoll } from '../../utils/polls';
import type { SuperLikeReplyTag } from '../../utils/superLikes';
import {
  commentMediaLabelFor,
  commentPreviewMedia,
  orderCommentMedia,
  type CommentMediaKind,
} from '../../utils/commentPreviewMedia';

export interface OptimisticReply {
  id: string;
  parentId: string;
  parentName?: string;
  userName: string;
  /** One line, for the comment preview under a feed card. */
  text: string;
  /** The reply as written, paragraphs and mentions intact, for the card
   *  that shows in the thread while the publish confirms. */
  body?: string;
  /** Bold/italic/lists the author wrote. Without it the card that shows
   *  while the publish confirms renders the reply as flat text. */
  richText?: string;
  /** Formatting for the copy written under a card embed. */
  richTextAfter?: string;
  /** Links the author kept as text. Without it the placeholder hides them
   *  as embed URLs and they reappear once the publish lands. */
  plainLinks?: string[];
  /** The order of the cards, photos and the rest. */
  layout?: string[];
  timestamp: number;
  mediaLabel?: string;
  mediaKinds?: CommentMediaKind[];
  images?: string[];
  poll?: PostPoll;
  /** The reply carries a SuperLike's message. */
  superLike?: SuperLikeReplyTag;
  publishedId?: string;
}

export const optimisticRepliesAtom = atom<OptimisticReply[]>([]);

export function createOptimisticReply(input: {
  parentId: string;
  parentName?: string;
  userName: string;
  text: string;
  richText?: string;
  richTextAfter?: string;
  plainLinks?: string[];
  layout?: string[];
  media?: Array<{ type: string; preview?: string }>;
  poll?: PostPoll | null;
  superLike?: SuperLikeReplyTag;
}): OptimisticReply {
  const media = input.media || [];
  const images = media
    .filter((item) => item.type === 'image' && item.preview?.trim())
    .map((item) => item.preview!.trim());
  const hasImages =
    images.length > 0 || media.some((item) => item.type === 'image');
  const hasVideos = media.some((item) => item.type === 'video');
  const hasGifs = media.some((item) => item.type === 'gif');
  const hasPoll =
    Array.isArray(input.poll?.options) && input.poll.options.length >= 2;
  const normalized = appLinksAsNames(input.text)
    .replace(/@\{([^}]+)\}/g, '@$1')
    .replace(/\s+/g, ' ')
    .trim();
  const preview = commentPreviewMedia(normalized);
  const kinds = new Set<CommentMediaKind>(preview.kinds);
  if (hasImages) kinds.add('image');
  if (hasVideos) kinds.add('video');
  if (hasGifs) kinds.add('gif');
  if (hasPoll) kinds.add('poll');
  const mediaKinds = orderCommentMedia(kinds);

  const timestamp = Date.now();
  return {
    id: `optimistic-${input.parentId}-${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    parentId: input.parentId,
    ...(input.parentName?.trim()
      ? { parentName: input.parentName.trim() }
      : {}),
    userName: input.userName,
    text: preview.text,
    ...(input.text.trim() ? { body: input.text.trim() } : {}),
    ...(input.richText?.trim() ? { richText: input.richText } : {}),
    ...(input.richTextAfter?.trim()
      ? { richTextAfter: input.richTextAfter }
      : {}),
    ...(input.plainLinks?.length ? { plainLinks: input.plainLinks } : {}),
    ...(input.layout?.length ? { layout: input.layout } : {}),
    timestamp,
    mediaLabel: preview.text ? undefined : commentMediaLabelFor(mediaKinds),
    ...(mediaKinds.length > 0 ? { mediaKinds } : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(hasPoll && input.poll ? { poll: input.poll } : {}),
    ...(input.superLike ? { superLike: input.superLike } : {}),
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
  return list.map((item) => (item.id === id ? { ...item, publishedId } : item));
}

export function removeOptimisticReply(
  list: OptimisticReply[],
  id: string
): OptimisticReply[] {
  return list.filter((item) => item.id !== id);
}
