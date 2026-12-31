import { atom } from 'jotai';
import { summarizeReplyBody, type ReplyPreview } from '../hooks/replyThread';
import {
  collectLibraryGifsFromMedia,
  type PostLibraryGif,
} from './libraryGifs';
import type { PostPoll } from './polls';
import type { PostAttachment } from './qdnAttachments';

export interface OptimisticEdit {
  data: Record<string, unknown>;
  updated: number;
  /** Original encrypted body, so a later edit still publishes into the group. */
  encryptedSource?: Record<string, unknown>;
}

export const optimisticEditsAtom = atom<Record<string, OptimisticEdit>>({});

type EditableMedia = {
  type?: string;
  preview?: string;
  existingVideo?: unknown;
  existingAttachment?: unknown;
  libraryGif?: unknown;
};

export function optimisticEditKey(name: string, identifier: string): string {
  return `${name.trim()}::${identifier.trim()}`;
}

export function saveOptimisticEdit(
  edits: Record<string, OptimisticEdit>,
  name: string,
  identifier: string,
  data: object,
  options?: { encryptedSource?: object | null }
): Record<string, OptimisticEdit> {
  if (!name.trim() || !identifier.trim()) return edits;
  const key = optimisticEditKey(name, identifier);
  const previous = edits[key];
  const encryptedSource =
    options && 'encryptedSource' in options
      ? options.encryptedSource || undefined
      : previous?.encryptedSource;
  return {
    ...edits,
    [key]: {
      data: data as Record<string, unknown>,
      updated: Date.now(),
      ...(encryptedSource
        ? { encryptedSource: encryptedSource as Record<string, unknown> }
        : {}),
    },
  };
}

export function clearOptimisticEdit(
  edits: Record<string, OptimisticEdit>,
  name: string,
  identifier: string
): Record<string, OptimisticEdit> {
  const key = optimisticEditKey(name, identifier);
  if (!edits[key]) return edits;
  const next = { ...edits };
  delete next[key];
  return next;
}

type EditableCard = {
  qortalMetadata?: {
    name?: string;
    identifier?: string;
    updated?: number;
  };
  data?: object;
};

/** The key an edit to this post waits under, if it has a name and identifier. */
export function optimisticEditKeyFor(
  post: EditableCard | null | undefined
): string | null {
  const name = post?.qortalMetadata?.name?.trim();
  const identifier = post?.qortalMetadata?.identifier?.trim();
  return name && identifier ? optimisticEditKey(name, identifier) : null;
}

export function applyOptimisticEdit<T extends EditableCard>(
  post: T,
  edits: Record<string, OptimisticEdit>
): T {
  const key = optimisticEditKeyFor(post);
  const edit = key ? edits[key] : undefined;
  if (!edit) return post;
  return {
    ...post,
    qortalMetadata: {
      ...post.qortalMetadata,
      updated: edit.updated,
    },
    data: edit.data,
  } as T;
}

/**
 * The body to show the moment an edit is sent, before QDN finishes publishing.
 * Encrypted posts keep their plaintext here so the card does not stay on the
 * previous decrypted text.
 */
export function optimisticEditFromContent<T extends object>(
  existing: T,
  content: {
    text: string;
    richText?: string;
    richTextAfter?: string;
    media?: EditableMedia[];
    poll?: unknown;
    plainLinks?: string[];
    layout?: string[];
  }
): T {
  const media = content.media || [];
  const next: Record<string, unknown> = {
    ...(existing as Record<string, unknown>),
    text: content.text,
    timestamp: Date.now(),
  };
  delete next.encryptedContent;

  const images = media
    .filter((item) => item.type === 'image' && item.preview?.trim())
    .map((item) => ({ src: item.preview!.trim() }));
  if (images.length > 0) next.images = images;
  else delete next.images;

  const videos = media
    .filter((item) => item.type === 'video' && item.existingVideo)
    .map((item) => item.existingVideo);
  if (videos.length > 0) next.videos = videos;
  else delete next.videos;

  const gifs = collectLibraryGifsFromMedia(media);
  if (gifs.length > 0) next.gifs = gifs;
  else delete next.gifs;

  const attachments = media
    .map((item) => item.existingAttachment)
    .filter((item) => item != null);
  if (attachments.length > 0) next.attachments = attachments;
  else delete next.attachments;

  if (content.poll) next.poll = content.poll;
  else delete next.poll;

  if (content.richText?.trim()) next.richText = content.richText;
  else delete next.richText;

  if (content.richTextAfter?.trim()) next.richTextAfter = content.richTextAfter;
  else delete next.richTextAfter;

  if (content.plainLinks && content.plainLinks.length > 0) {
    next.plainLinks = content.plainLinks;
  } else {
    delete next.plainLinks;
  }

  if (content.layout?.length) next.layout = content.layout;
  else delete next.layout;

  return next as T;
}

/** Hover rows keep the previous comment until this replaces their text. */
/** What the composer needs to reopen a post for editing. */
export interface EditableContent {
  text: string;
  richText?: string;
  richTextAfter?: string;
  images?: unknown[];
  videos?: unknown[];
  gifs?: PostLibraryGif[];
  attachments?: PostAttachment[];
  poll?: PostPoll;
  plainLinks?: string[];
  layout?: string[];
}

/**
 * Read the body a card is showing back into composer content, for reopening
 * a group post that still has an optimistic edit on it. This is the inverse
 * of optimisticEditFromContent: a field one copies and the other skips is
 * lost on the next save. Reopening used to skip richTextAfter, so saving
 * deleted the formatting under the card from QDN.
 */
export function editableContentFromShown(
  shown: Record<string, unknown>
): EditableContent {
  return {
    text: typeof shown.text === 'string' ? shown.text : '',
    ...(typeof shown.richText === 'string' ? { richText: shown.richText } : {}),
    ...(typeof shown.richTextAfter === 'string'
      ? { richTextAfter: shown.richTextAfter }
      : {}),
    ...(Array.isArray(shown.images) ? { images: shown.images } : {}),
    ...(Array.isArray(shown.videos) ? { videos: shown.videos } : {}),
    ...(Array.isArray(shown.gifs)
      ? { gifs: shown.gifs as PostLibraryGif[] }
      : {}),
    ...(Array.isArray(shown.attachments)
      ? { attachments: shown.attachments as PostAttachment[] }
      : {}),
    ...(shown.poll && typeof shown.poll === 'object'
      ? { poll: shown.poll as PostPoll }
      : {}),
    ...(Array.isArray(shown.plainLinks)
      ? {
          plainLinks: shown.plainLinks.filter(
            (link): link is string => typeof link === 'string'
          ),
        }
      : {}),
    ...(Array.isArray(shown.layout)
      ? {
          layout: shown.layout.filter(
            (block): block is string => typeof block === 'string'
          ),
        }
      : {}),
  };
}

export function applyEditToReplyPreviews(
  comments: ReplyPreview[],
  edits: Record<string, OptimisticEdit>
): ReplyPreview[] {
  if (Object.keys(edits).length === 0) return comments;
  const visit = (nodes: ReplyPreview[]): ReplyPreview[] => {
    let changed = false;
    const next = nodes.map((node) => {
      const replies = visit(node.replies);
      const edit = edits[optimisticEditKey(node.userName, node.identifier)];
      if (!edit && replies === node.replies) return node;
      changed = true;
      if (!edit) return { ...node, replies };
      const summary = summarizeReplyBody(edit.data);
      return {
        ...node,
        text: summary.text,
        mediaLabel: summary.mediaLabel,
        mediaKinds: summary.mediaKinds,
        isEncrypted: summary.isEncrypted,
        replies,
      };
    });
    return changed ? next : nodes;
  };
  return visit(comments);
}
