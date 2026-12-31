import { isLibraryGifEmbedUrl } from './libraryGifs';
import {
  attachmentKind,
  isGifFile,
  isVideoAttachment,
  parseAttachmentEmbed,
} from './qdnAttachments';
import { isEmbeddableVideoLink, isTorqPostLinkFor } from './quitterCompat';
import { parseSubscreenLink } from './subscreenLinks';

export type CommentMediaKind =
  | 'image'
  | 'video'
  | 'gif'
  | 'poll'
  | 'audio'
  | 'file';

export const COMMENT_MEDIA_ORDER: CommentMediaKind[] = [
  'video',
  'image',
  'gif',
  'audio',
  'poll',
  'file',
];

export const COMMENT_MEDIA_LABEL: Record<CommentMediaKind, string> = {
  image: 'Photo',
  video: 'Video',
  gif: 'GIF',
  poll: 'Poll',
  audio: 'Audio',
  file: 'File',
};

const URL_RE = /https?:\/\/[^\s<>"']+|qortal:\/\/[^\s<>"']+/gi;

export function orderCommentMedia(
  kinds: Iterable<CommentMediaKind>
): CommentMediaKind[] {
  const present = new Set(kinds);
  return COMMENT_MEDIA_ORDER.filter((kind) => present.has(kind));
}

export function commentMediaLabelFor(
  kinds: CommentMediaKind[]
): string | undefined {
  const has = (kind: CommentMediaKind) => kinds.includes(kind);
  if ((has('image') || has('gif')) && has('video')) return 'Shared media';
  if (has('image')) return 'Shared a photo';
  if (has('gif')) return 'Shared a GIF';
  if (has('video')) return 'Shared a video';
  if (has('poll')) return 'Started a poll';
  if (has('audio')) return 'Shared audio';
  if (has('file')) return 'Shared a file';
  return undefined;
}

export function kindsFromMediaLabel(label?: string): CommentMediaKind[] {
  switch (label) {
    case 'Shared media':
      return ['image', 'video'];
    case 'Shared a photo':
      return ['image'];
    case 'Shared a video':
      return ['video'];
    case 'Shared a GIF':
      return ['gif'];
    case 'Started a poll':
      return ['poll'];
    case 'Shared audio':
      return ['audio'];
    case 'Shared a file':
      return ['file'];
    default:
      return [];
  }
}

function kindFromAttachment(attachment: {
  service?: string;
  mimeType?: string;
  filename?: string;
}): CommentMediaKind {
  if (isVideoAttachment(attachment)) return 'video';
  if (
    isGifFile({
      name: attachment.filename || '',
      type: attachment.mimeType,
    })
  ) {
    return 'gif';
  }
  const kind = attachmentKind(attachment);
  if (kind === 'image') return 'image';
  if (kind === 'audio') return 'audio';
  return 'file';
}

function kindForUrl(url: string): CommentMediaKind | null {
  const attachment = parseAttachmentEmbed(url);
  if (attachment) return kindFromAttachment(attachment);
  if (isLibraryGifEmbedUrl(url)) return 'gif';
  if (/^qortal:\/\/use-embed\/IMAGE\?/i.test(url)) return 'image';
  if (
    isEmbeddableVideoLink(url) ||
    // A Subscreen title is a card now, but still something to watch.
    parseSubscreenLink(url) !== null ||
    /^qortal:\/\/use-embed\/VIDEO\?/i.test(url)
  ) {
    return 'video';
  }
  if (/^qortal:\/\/use-embed\/AUDIO\?/i.test(url)) return 'audio';
  return null;
}

function cleanPreviewText(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Drop raw embed URLs and report the attachment kinds they stand for. */
export function commentPreviewMedia(
  text: string,
  self?: { name?: string; identifier?: string }
): { text: string; kinds: CommentMediaKind[] } {
  const kinds = new Set<CommentMediaKind>();
  const next = String(text || '').replace(URL_RE, (raw) => {
    // The comment's own Torq link is only there for Quitter readers. Its
    // poll, GIF, or files come from the stored body, not from this link.
    if (
      self?.name &&
      self.identifier &&
      isTorqPostLinkFor(raw, self.name, self.identifier)
    ) {
      return '';
    }
    const kind = kindForUrl(raw);
    if (!kind) return raw;
    kinds.add(kind);
    return '';
  });
  return {
    text: cleanPreviewText(next),
    kinds: orderCommentMedia(kinds),
  };
}

export function kindFromStoredAttachment(
  value: unknown
): CommentMediaKind | null {
  if (!value || typeof value !== 'object') return null;
  const attachment = value as {
    service?: unknown;
    mimeType?: unknown;
    filename?: unknown;
  };
  return kindFromAttachment({
    service: typeof attachment.service === 'string' ? attachment.service : '',
    mimeType:
      typeof attachment.mimeType === 'string' ? attachment.mimeType : '',
    filename:
      typeof attachment.filename === 'string' ? attachment.filename : '',
  });
}
