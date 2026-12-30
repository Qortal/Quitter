import { FriendlyError } from './friendlyError';

declare const qortalRequest: (params: Record<string, unknown>) => Promise<unknown>;

export const TORQ_FILE_PREFIX = 'torq_file_';
export const QSHARE_FILE_PREFIX = 'qshare_file_';
export const QSHARE_METADATA_SUFFIX = '_metadata';

export type AttachmentKind =
  | 'audio'
  | 'pdf'
  | 'image'
  | 'text'
  | 'archive'
  | 'other';

export type AttachmentSource = 'upload' | 'qshare' | 'qdn';

export interface AttachmentThumbnail {
  name: string;
  service: 'IMAGE' | 'THUMBNAIL';
  identifier: string;
}

export interface PostAttachment {
  name: string;
  service: string;
  identifier: string;
  filename: string;
  mimeType: string;
  size?: number;
  title?: string;
  thumbnail?: AttachmentThumbnail;
  source?: AttachmentSource;
  /** Q-Share share page uses the DOCUMENT `_metadata` id, not the FILE id. */
  shareIdentifier?: string;
  shareName?: string;
  /** Transient Q-Share cover; never persist on the post. */
  coverDataUrl?: string;
  key?: string;
  iv?: string;
}

export type AttachmentRef = {
  url: string;
  kind: 'embed' | 'qshare' | 'resource' | 'identifier' | 'webbuilder';
  name?: string;
  service?: string;
  identifier: string;
};

const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus'];
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'];
const TEXT_EXT = [
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'html',
  'htm',
  'xml',
  'rtf',
  'log',
  'yml',
  'yaml',
  'ini',
  'toml',
  'css',
  'js',
  'ts',
];
const OFFICE_EXT = [
  'doc',
  'docx',
  'odt',
  'ods',
  'odp',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'epub',
  'pages',
];
const ARCHIVE_EXT = ['zip', 'apk', 'rar', '7z', 'gz', 'tar', 'tgz'];
const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'qt', 'webm', '3gp'];

export const PUBLISH_FILES_ACCEPT = [
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.android.package-archive',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/epub+zip',
  'application/rtf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'audio/*',
  '.pdf',
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.csv',
  '.html',
  '.htm',
  '.xml',
  '.rtf',
  '.log',
  '.yml',
  '.yaml',
  '.ini',
  '.toml',
  '.css',
  '.js',
  '.ts',
  '.doc',
  '.docx',
  '.odt',
  '.ods',
  '.odp',
  '.epub',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.pages',
  '.zip',
  '.apk',
  '.7z',
  '.rar',
  '.gz',
  '.tar',
  '.tgz',
  '.mp3',
  '.wav',
  '.ogg',
  '.flac',
  '.m4a',
  '.aac',
  '*/*',
].join(',');
export const MAX_PUBLISH_FILE_BYTES = 2 * 1024 ** 3 - 1;
const FILE_ID_RE = /(?:qshare_file|torq_file)_[A-Za-z0-9_-]+/i;
const FILE_ID_FIND_RE = /(?:qshare_file|torq_file)_[A-Za-z0-9_-]+/gi;
const QSHARE_SHARE_RE =
  /^qortal:\/\/APP\/Q-Share\/share\/([^/\s?#]+)\/([^/\s?#]+)/i;
/** An album of the new Q-Tube's Music (NewPipe while it is tested): a share. */
const QTUBE_ALBUM_RE =
  /^qortal:\/\/APP\/(?:Q-?Tube|NewPipe)\/music\/album\/([^/\s?#]+)\/([^/\s?#]+)/i;
const QMANAGER_FILE_RE =
  /^qortal:\/\/APP\/Q-Manager\/file\/([^/\s?#]+)\/([^/\s?#]+)/i;
const RESOURCE_LINK_RE =
  /^qortal:\/\/(FILE|FILES|AUDIO|VIDEO|DOCUMENT|ATTACHMENT|IMAGE|THUMBNAIL)\/([^/\s?#]+)\/([^/\s?#]+)/i;
const ATTACHMENT_EMBED_RE = /^qortal:\/\/use-embed\/ATTACHMENT\?(.+)$/i;
const ATTACHMENT_EMBED_MARKER_RE = /^qortal:\/\/use-embed\/ATTACHMENT\?/i;
const QORTAL_FIND_RE = /qortal:\/\/[^\s<>"']+/gi;

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

export function decodeLinkPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function encodeQdnSeg(value: string): string {
  return encodeURIComponent(value);
}

export function fileExtension(filename: string): string {
  const name = String(filename || '').trim();
  const dot = name.lastIndexOf('.');
  if (dot < 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

// Players only know the registered types: there is no `audio/m4a`.
const AUDIO_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  opus: 'audio/ogg',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  wav: 'audio/wav',
};

/** The type a media element can play, from what a phone's file picker reported. */
export function playableAudioMime(attachment: {
  mimeType?: string;
  filename?: string;
}): string {
  const mime = String(attachment.mimeType || '').toLowerCase().trim();
  if (mime === 'audio/m4a' || mime === 'audio/x-m4a') return 'audio/mp4';
  if (mime.startsWith('audio/')) return mime;
  return guessMimeFromFilename(attachment.filename || '');
}

export function guessMimeFromFilename(filename: string): string {
  const ext = fileExtension(filename);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'apk') return 'application/vnd.android.package-archive';
  if (ext === 'zip') return 'application/zip';
  if (ext === 'json') return 'application/json';
  if (ext === 'md' || ext === 'markdown') return 'text/markdown';
  if (ext === 'doc') return 'application/msword';
  if (ext === 'docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (ext === 'odt') return 'application/vnd.oasis.opendocument.text';
  if (ext === 'rtf') return 'application/rtf';
  if (ext === 'epub') return 'application/epub+zip';
  if (ext === 'xls') return 'application/vnd.ms-excel';
  if (ext === 'xlsx') {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (ext === 'ppt') return 'application/vnd.ms-powerpoint';
  if (ext === 'pptx') {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (AUDIO_EXT.includes(ext)) return AUDIO_MIME[ext] || `audio/${ext}`;
  if (VIDEO_EXT.includes(ext)) {
    return ext === 'webm' ? 'video/webm' : 'video/mp4';
  }
  if (IMAGE_EXT.includes(ext)) return ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  if (TEXT_EXT.includes(ext)) return `text/${ext === 'txt' ? 'plain' : ext}`;
  return 'application/octet-stream';
}

export function isVideoFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  return mime.startsWith('video/') || VIDEO_EXT.includes(fileExtension(file.name));
}

/** A QDN file that should play in the post, not sit in the file list. */
export function isVideoAttachment(attachment: {
  service?: string;
  mimeType?: string;
  filename?: string;
}): boolean {
  const service = String(attachment.service || '').toUpperCase();
  if (service === 'VIDEO') return true;
  return isVideoFile({
    name: attachment.filename || '',
    type: attachment.mimeType,
  });
}

export function isGifFile(file: { name: string; type?: string }): boolean {
  return (file.type || '').toLowerCase() === 'image/gif' || fileExtension(file.name) === 'gif';
}

export function attachmentServiceForFile(file: {
  name: string;
  type?: string;
}): 'AUDIO' | 'FILE' {
  const mime = (file.type || '').toLowerCase();
  const ext = fileExtension(file.name);
  if (mime.startsWith('audio/') || AUDIO_EXT.includes(ext)) return 'AUDIO';
  return 'FILE';
}

export function attachmentKind(attachment: {
  service?: string;
  mimeType?: string;
  filename?: string;
}): AttachmentKind {
  const mime = String(attachment.mimeType || '').toLowerCase();
  const filename = String(attachment.filename || '');
  const ext = fileExtension(filename);
  const service = String(attachment.service || '').toUpperCase();

  if (
    service === 'AUDIO' ||
    service === 'VOICE' ||
    service === 'PODCAST' ||
    mime.startsWith('audio/') ||
    AUDIO_EXT.includes(ext)
  ) {
    return 'audio';
  }
  if (mime.includes('pdf') || ext === 'pdf') return 'pdf';
  if (
    service === 'IMAGE' ||
    service === 'THUMBNAIL' ||
    mime.startsWith('image/') ||
    IMAGE_EXT.includes(ext)
  ) {
    return 'image';
  }
  if (
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('rtf') ||
    TEXT_EXT.includes(ext)
  ) {
    return 'text';
  }
  if (
    OFFICE_EXT.includes(ext) ||
    mime.includes('officedocument') ||
    mime.includes('msword') ||
    mime.includes('opendocument') ||
    mime.includes('ms-excel') ||
    mime.includes('ms-powerpoint') ||
    mime.includes('epub')
  ) {
    return 'other';
  }
  if (
    ARCHIVE_EXT.includes(ext) ||
    mime.includes('zip') ||
    mime.includes('android.package')
  ) {
    return 'archive';
  }
  return 'other';
}

export function sanitizeFileSlug(value: string): string {
  const slug = String(value || '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
    .toLowerCase();
  return slug.slice(0, 30) || 'file';
}

export function createTorqFileIdentifier(title: string, id: string): string {
  return `${TORQ_FILE_PREFIX}${sanitizeFileSlug(title)}_${id}`;
}

export function createQshareFileIdentifier(title: string, id: string): string {
  return `${QSHARE_FILE_PREFIX}${sanitizeFileSlug(title)}_${id}`;
}

export function createQshareMetadataIdentifier(
  title: string,
  id: string
): string {
  return `${createQshareFileIdentifier(title, id)}${QSHARE_METADATA_SUFFIX}`;
}

export function sanitizePublishFilename(filename: string): string {
  return String(filename || 'file').replace(/[\r\n/<>:"'\\*|?]+/g, '') || 'file';
}

export function normalizeAttachmentFilename(
  next: string,
  original = ''
): string {
  const cleaned = sanitizePublishFilename(String(next || '').trim());
  const fallback = sanitizePublishFilename(original) || 'file';
  if (!cleaned) return fallback;
  const originalExt = fileExtension(original || fallback);
  if (originalExt && !fileExtension(cleaned)) {
    return `${cleaned}.${originalExt}`;
  }
  return cleaned;
}

export function fileWithName(file: File, filename: string): File {
  const name = normalizeAttachmentFilename(filename, file.name);
  if (!name || file.name === name) return file;
  return new File([file], name, {
    type: file.type || guessMimeFromFilename(name),
    lastModified: file.lastModified,
  });
}

/** v2, v0.0.19 or 3.0.1: release numbers people put in titles. */
const VERSION_TOKEN = /^(?:v\d{1,3}|v?\d+(?:\.\d+)+)$/i;

const KEEP_NAME_TOKENS =
  /^(h264|h265|x264|x265|1080p|720p|480p|2160p|4k|mp3|mp4|pdf|aiff|wav)$/i;

function attachmentStem(filename: string): { stem: string; ext: string } {
  const name = String(filename || '').trim();
  const ext = fileExtension(name);
  // A dotted number ends a version ("GO 3.0 v0.0.19"), not a file type.
  if (!/^[a-z0-9]+$/.test(ext) || !/[a-z]/.test(ext)) {
    return { stem: name, ext: '' };
  }
  return { stem: name.slice(0, name.lastIndexOf('.')), ext };
}

function stripTechnicalPrefix(stem: string): string {
  if (/^subscreen_trailervid_/i.test(stem)) {
    return stem.replace(/^subscreen_trailervid_/i, 'trailer ');
  }
  if (/^subscreen_trailer_/i.test(stem)) {
    return stem.replace(/^subscreen_trailer_/i, 'trailer ');
  }
  return stem
    .replace(/^(?:qshare_file_|torq_file_|torq_thumb_|qtube_vid_|qtube_)/i, '')
    .replace(/_metadata$/i, '');
}

function isNoiseToken(token: string): boolean {
  if (KEEP_NAME_TOKENS.test(token)) return false;
  if (/^(19|20)\d{2}$/.test(token)) return false;
  if (VERSION_TOKEN.test(token)) return false;
  if (/^[0-9a-f]{8,}$/i.test(token)) return true;
  if (/^\d{6,}$/.test(token)) return true;
  if (token.length >= 6 && token.length <= 12 && /\d/.test(token) && /[a-z]/i.test(token)) {
    const digits = token.replace(/\D/g, '').length;
    if (/[a-z]/.test(token) && /[A-Z]/.test(token)) return true;
    if (digits >= 2) return true;
  }
  return false;
}

function splitCamel(token: string): string[] {
  const split = token
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z]{2,})/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean);
  return split.length ? split : [token];
}

function presentToken(token: string): string {
  if (VERSION_TOKEN.test(token)) return token.toLowerCase();
  if (/[A-Z]/.test(token)) return token;
  return token.charAt(0).toUpperCase() + token.slice(1);
}

/**
 * A name somebody wrote, such as "Live @ Ultra - Oliver Heldens": words with
 * spaces, and nothing a machine put in. It is shown as it is.
 */
function isWrittenName(stem: string): boolean {
  return (
    /\s/.test(stem) &&
    !stem.includes('_') &&
    !stem.split(/[\s-]+/).some(isNoiseToken)
  );
}

/** Turns identifiers and machine filenames into a readable label. */
export function humanizeAttachmentLabel(filename: string): string {
  const { stem } = attachmentStem(filename);
  if (!stem) return '';
  if (isWrittenName(stem)) return stem.replace(/\s+/g, ' ').trim();
  const prepared = stripTechnicalPrefix(stem)
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      ' '
    )
    .trim();
  const split = prepared
    .split(/[\s_-]+/)
    .flatMap((token) => (isNoiseToken(token) ? [] : splitCamel(token)))
    .filter(Boolean);
  const kept = split.filter((token) => !isNoiseToken(token));
  const words = kept.filter(
    (token) => token.length > 1 || /^(a|i|\d+)$/i.test(token)
  );
  const tokens = words.length ? words : kept;
  const label = tokens.join(' ').replace(/\s+/g, ' ').trim();
  if (!label) return stem;
  const noisy =
    prepared !== stem ||
    /[_-]/.test(stem) ||
    tokens.length !== split.length ||
    label.toLowerCase() !== stem.toLowerCase();
  if (!noisy) return label;
  return tokens.map(presentToken).join(' ');
}

export function humanizeAttachmentFilename(filename: string): string {
  const raw = String(filename || '').trim();
  if (!raw) return 'file';
  const { ext } = attachmentStem(raw);
  const label = humanizeAttachmentLabel(raw);
  if (!ext) return label || raw;
  const base = label.replace(new RegExp(`\\.${ext}$`, 'i'), '').trim();
  return `${base || 'file'}.${ext}`;
}

export function defaultAttachmentTitle(filename: string): string {
  const name = String(filename || '').trim() || 'file';
  const ext = fileExtension(name);
  const label = humanizeAttachmentLabel(name) || name;
  if (ARCHIVE_EXT.includes(ext)) {
    const base = label.replace(new RegExp(`\\.${ext}$`, 'i'), '').trim();
    return `${base || 'file'}.${ext}`;
  }
  if (!ext) return label;
  return label;
}

const QDN_DESCRIPTION_MAX = 240;

export function buildQshareDescription(options: {
  title?: string;
  postText?: string;
  postLink?: string;
}): { body: string; resource: string } {
  const title = String(options.title || '').trim();
  const postText = String(options.postText || '').trim();
  const postLink = String(options.postLink || '').trim();
  const chunks: string[] = [];
  if (postText) chunks.push(postText);
  else if (title) chunks.push(title);
  if (postLink && !chunks.some((part) => part.includes(postLink))) {
    chunks.push(postLink);
  }
  const body = chunks.join('\n\n') || title || 'Files';
  if (body.length <= QDN_DESCRIPTION_MAX) return { body, resource: body };
  if (postLink && postLink.length < QDN_DESCRIPTION_MAX - 4) {
    const room = QDN_DESCRIPTION_MAX - postLink.length - 2;
    const head = body.includes(postLink)
      ? body.slice(0, body.lastIndexOf(postLink))
      : body;
    return {
      body,
      resource: `${head.slice(0, Math.max(0, room)).trimEnd()}\n\n${postLink}`,
    };
  }
  return { body, resource: body.slice(0, QDN_DESCRIPTION_MAX) };
}

export function filterPublishableFiles(files: File[]): {
  accepted: File[];
  rejected: Array<{ file: File; reason: 'gif' | 'video' | 'size' }>;
} {
  const accepted: File[] = [];
  const rejected: Array<{ file: File; reason: 'gif' | 'video' | 'size' }> = [];
  for (const file of files) {
    if (isGifFile(file)) {
      rejected.push({ file, reason: 'gif' });
      continue;
    }
    if (isVideoFile(file)) {
      rejected.push({ file, reason: 'video' });
      continue;
    }
    if (file.size > MAX_PUBLISH_FILE_BYTES) {
      rejected.push({ file, reason: 'size' });
      continue;
    }
    accepted.push(file);
  }
  return { accepted, rejected };
}

export function dataUrlToImageFile(dataUrl: string): File | null {
  const match = String(dataUrl || '').match(
    /^data:(image\/[a-zA-Z0+.-]+);base64,(.+)$/
  );
  if (!match) return null;
  try {
    const binary = atob(match[2]);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const type = match[1];
    const ext = type.includes('png')
      ? 'png'
      : type.includes('webp')
        ? 'webp'
        : 'jpg';
    return new File([bytes], `cover.${ext}`, { type });
  } catch {
    return null;
  }
}

export function isQshareMetadataIdentifier(identifier: string): boolean {
  const id = String(identifier || '');
  return (
    id.startsWith(QSHARE_FILE_PREFIX) && id.endsWith(QSHARE_METADATA_SUFFIX)
  );
}

export function isFileIdentifier(identifier: string): boolean {
  return FILE_ID_RE.test(String(identifier || '').trim());
}

/** A single QDN identifier, whatever app published it. */
export function isBareQdnIdentifier(value: string): boolean {
  const id = String(value || '').trim();
  if (!id || id.length > 128) return false;
  if (/[\s/\\?#]/.test(id) || id.includes('://')) return false;
  return /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(id);
}

export function attachmentKey(attachment: {
  name: string;
  service: string;
  identifier: string;
}): string {
  return `${attachment.name}:${attachment.service}:${attachment.identifier}`.toLowerCase();
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

// Resources published again this visit, such as an edited Rev's poster, by
// `service/name/identifier`. Their URLs change with each publish, so a
// picture already shown is loaded again rather than taken from the cache.
const republished = new Map<string, number>();
const republishListeners = new Set<() => void>();
let republishCount = 0;

function republishKey(name: string, service: string, identifier: string) {
  return `${service}/${name}/${identifier}`;
}

/** Marks resources as published again, so their URLs load them afresh. */
export function markQdnRepublished(
  resources: { name: string; service: string; identifier: string }[]
) {
  if (!resources.length) return;
  republishCount += 1;
  for (const { name, service, identifier } of resources) {
    republished.set(republishKey(name, service, identifier), republishCount);
  }
  republishListeners.forEach((listener) => listener());
}

/** Calls back whenever markQdnRepublished does. Returns an unsubscribe. */
export function subscribeQdnRepublished(listener: () => void): () => void {
  republishListeners.add(listener);
  return () => {
    republishListeners.delete(listener);
  };
}

/** Changes whenever a resource is published again, for re-rendering. */
export function qdnRepublishStamp(): number {
  return republishCount;
}

export function qdnArbitraryUrl(
  name: string,
  service: string,
  identifier: string,
  options: { async?: boolean; key?: string } = {}
): string {
  const path = `/arbitrary/${encodeQdnSeg(service)}/${encodeQdnSeg(name)}/${encodeQdnSeg(identifier)}`;
  const params = new URLSearchParams();
  if (options.async !== false) params.set('async', 'true');
  if (options.key) params.set('key', options.key);
  const version = republished.get(republishKey(name, service, identifier));
  if (version) params.set('v', String(version));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function attachmentThumbnailUrl(
  thumbnail?: AttachmentThumbnail | null,
  options: { async?: boolean } = {}
): string | undefined {
  if (!thumbnail?.name || !thumbnail.identifier) return undefined;
  return qdnArbitraryUrl(
    thumbnail.name,
    thumbnail.service || 'IMAGE',
    thumbnail.identifier,
    { async: options.async }
  );
}

export function qshareAppLink(name: string, metadataId: string): string {
  return `qortal://APP/Q-Share/share/${encodeURIComponent(name)}/${encodeURIComponent(metadataId)}`;
}

export function qshareShareIdentifier(
  attachment: Pick<PostAttachment, 'identifier' | 'shareIdentifier'>
): string {
  const share = String(attachment.shareIdentifier || '').trim();
  if (isQshareMetadataIdentifier(share)) return share;
  const identifier = String(attachment.identifier || '').trim();
  if (isQshareMetadataIdentifier(identifier)) return identifier;
  return share || identifier;
}

export function canOpenQshareShare(
  attachment: Pick<PostAttachment, 'identifier' | 'shareIdentifier'>
): boolean {
  return isQshareMetadataIdentifier(qshareShareIdentifier(attachment));
}

export function attachmentQshareLink(attachment: PostAttachment): string {
  return qshareAppLink(
    attachment.shareName || attachment.name,
    qshareShareIdentifier(attachment)
  );
}

/** The picture Q-Share makes for a share: a THUMBNAIL, named in its document. */
function madeThumbnail(value: unknown): AttachmentThumbnail | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { service, name, identifier } = value as Record<string, unknown>;
  return service === 'THUMBNAIL' &&
    typeof name === 'string' &&
    name.trim() &&
    typeof identifier === 'string' &&
    identifier.trim()
    ? { name, service, identifier }
    : undefined;
}

function thumbnailFromHref(href?: string): AttachmentThumbnail | undefined {
  const raw = String(href || '').trim();
  if (!raw || raw.startsWith('data:')) return undefined;
  const qortal = raw.match(
    /^qortal:\/\/(IMAGE|THUMBNAIL)\/([^/\s?#]+)(?:\/([^/\s?#]+))?/i
  );
  if (qortal) {
    const name = decodeLinkPart(qortal[2]).trim();
    const identifier = decodeLinkPart(qortal[3] || '').trim();
    if (name && identifier) {
      return {
        name,
        service: qortal[1].toUpperCase() === 'THUMBNAIL' ? 'THUMBNAIL' : 'IMAGE',
        identifier,
      };
    }
  }
  const arbitrary = raw.match(
    /\/arbitrary\/(IMAGE|THUMBNAIL)\/([^/?#]+)\/([^/?#]+)/i
  );
  if (!arbitrary) return undefined;
  const name = decodeLinkPart(arbitrary[2]).trim();
  const identifier = decodeLinkPart(arbitrary[3]).trim();
  if (!name || !identifier) return undefined;
  return {
    name,
    service: arbitrary[1].toUpperCase() === 'THUMBNAIL' ? 'THUMBNAIL' : 'IMAGE',
    identifier,
  };
}

export function buildAttachmentEmbed(attachment: PostAttachment): string {
  const params = new URLSearchParams({
    name: attachment.name,
    service: attachment.service,
    identifier: attachment.identifier,
    mimeType: attachment.mimeType || guessMimeFromFilename(attachment.filename),
    fileName: attachment.filename,
  });
  if (attachment.title) params.set('title', attachment.title);
  if (attachment.size) params.set('size', String(attachment.size));
  if (attachment.source) params.set('source', attachment.source);
  if (attachment.shareIdentifier) {
    params.set('shareIdentifier', attachment.shareIdentifier);
  }
  if (attachment.shareName) params.set('shareName', attachment.shareName);
  if (attachment.thumbnail) {
    params.set('thumbName', attachment.thumbnail.name);
    params.set('thumbService', attachment.thumbnail.service);
    params.set('thumbIdentifier', attachment.thumbnail.identifier);
  }
  return `qortal://use-embed/ATTACHMENT?${params.toString()}`;
}

export function parseAttachmentEmbed(url: string): PostAttachment | null {
  const raw = stripTrailingPunctuation(String(url || '').trim());
  const match = raw.match(ATTACHMENT_EMBED_RE);
  if (!match) return null;
  const params = new URLSearchParams(match[1]);
  const name = (params.get('name') || '').trim();
  const identifier = (params.get('identifier') || '').trim();
  const service = (params.get('service') || 'FILE').trim().toUpperCase();
  const filename =
    (params.get('fileName') || params.get('filename') || identifier || 'file').trim();
  if (!name || !identifier) return null;
  const thumbName = (params.get('thumbName') || '').trim();
  const thumbIdentifier = (params.get('thumbIdentifier') || '').trim();
  const size = Number(params.get('size') || '');
  return {
    name,
    service,
    identifier,
    filename,
    mimeType:
      (params.get('mimeType') || guessMimeFromFilename(filename)).trim(),
    ...(Number.isFinite(size) && size > 0 ? { size } : {}),
    ...(params.get('title') ? { title: params.get('title') || undefined } : {}),
    ...(params.get('source')
      ? { source: params.get('source') as AttachmentSource }
      : {}),
    ...(params.get('shareIdentifier')
      ? { shareIdentifier: params.get('shareIdentifier') || undefined }
      : {}),
    ...(params.get('shareName')
      ? { shareName: params.get('shareName') || undefined }
      : {}),
    ...(thumbName && thumbIdentifier
      ? {
          thumbnail: {
            name: thumbName,
            service: ((params.get('thumbService') || 'IMAGE').toUpperCase() ===
            'THUMBNAIL'
              ? 'THUMBNAIL'
              : 'IMAGE') as 'IMAGE' | 'THUMBNAIL',
            identifier: thumbIdentifier,
          },
        }
      : {}),
  };
}

export function parseQshareShareLink(
  url: string
): { name: string; identifier: string } | null {
  const match = stripTrailingPunctuation(String(url || '').trim()).match(
    QSHARE_SHARE_RE
  );
  if (!match) return null;
  const name = decodeLinkPart(match[1]).trim();
  const identifier = decodeLinkPart(match[2]).trim();
  if (!name || !identifier) return null;
  return { name, identifier };
}

/**
 * The Q-Share share an album link of Q-Tube's Music names. A link copied from
 * one of its songs ends in that song's file too; it is still the album's.
 */
export function parseQTubeAlbumLink(
  url: string
): { name: string; identifier: string } | null {
  const match = stripTrailingPunctuation(String(url || '').trim()).match(
    QTUBE_ALBUM_RE
  );
  if (!match) return null;
  const name = decodeLinkPart(match[1]).trim();
  const identifier = decodeLinkPart(match[2]).trim();
  if (!name || !isQshareMetadataIdentifier(identifier)) return null;
  return { name, identifier };
}

/** The album links in a text, for the post box to attach their files. */
export function findQTubeAlbumRefs(text: string): AttachmentRef[] {
  const found = new Map<string, AttachmentRef>();
  for (const raw of String(text || '').match(QORTAL_FIND_RE) || []) {
    const url = stripTrailingPunctuation(raw);
    const album = parseQTubeAlbumLink(url);
    if (!album || found.has(url)) continue;
    found.set(url, { url, kind: 'qshare', service: 'DOCUMENT', ...album });
  }
  return [...found.values()];
}

export function parseQmanagerFileLink(
  url: string
): { name: string; identifier: string } | null {
  const match = stripTrailingPunctuation(String(url || '').trim()).match(
    QMANAGER_FILE_RE
  );
  if (!match) return null;
  const name = decodeLinkPart(match[1]).trim();
  const identifier = decodeLinkPart(match[2]).trim();
  if (!name || !identifier) return null;
  return { name, identifier };
}

export function parseQdnResourceLink(url: string): {
  name: string;
  service: string;
  identifier: string;
} | null {
  const match = stripTrailingPunctuation(String(url || '').trim()).match(
    RESOURCE_LINK_RE
  );
  if (!match) return null;
  const service = match[1].toUpperCase();
  const name = decodeLinkPart(match[2]).trim();
  const identifier = decodeLinkPart(match[3]).trim();
  if (!name || !identifier) return null;
  return { name, service, identifier };
}

/** Any attachment embed marker, including one whose file id did not parse. */
export function isAttachmentEmbedMarker(url: string): boolean {
  return ATTACHMENT_EMBED_MARKER_RE.test(
    stripTrailingPunctuation(String(url || '').trim())
  );
}

export function isAttachmentEmbedUrl(url: string): boolean {
  return parseAttachmentEmbed(url) !== null;
}

export function isQshareShareLink(url: string): boolean {
  return parseQshareShareLink(url) !== null;
}

export function isQdnAttachmentLink(url: string): boolean {
  return Boolean(
    parseAttachmentEmbed(url) ||
      parseQshareShareLink(url) ||
      parseQmanagerFileLink(url) ||
      parseQdnResourceLink(url) ||
      /(?:qortal:\/\/WEBSITE\/|\/(?:render\/)?WEBSITE\/)[^#\s]+#folder/i.test(
        url
      )
  );
}

export function findAttachmentRefsInText(text: string): AttachmentRef[] {
  const found: AttachmentRef[] = [];
  const seen = new Set<string>();
  const source = String(text || '');

  const push = (ref: AttachmentRef) => {
    const key = `${ref.kind}:${ref.name || ''}:${ref.service || ''}:${ref.identifier}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push(ref);
  };

  for (const raw of source.match(QORTAL_FIND_RE) || []) {
    const url = stripTrailingPunctuation(raw);
    const embed = parseAttachmentEmbed(url);
    if (embed) {
      push({
        url,
        kind: 'embed',
        name: embed.name,
        service: embed.service,
        identifier: embed.identifier,
      });
      continue;
    }
    const share = parseQshareShareLink(url);
    if (share) {
      push({
        url,
        kind: 'qshare',
        name: share.name,
        service: 'DOCUMENT',
        identifier: share.identifier,
      });
      continue;
    }
    const manager = parseQmanagerFileLink(url);
    if (manager) {
      push({
        url,
        kind: 'resource',
        name: manager.name,
        service: 'FILE',
        identifier: manager.identifier,
      });
      continue;
    }
    const resource = parseQdnResourceLink(url);
    if (resource) {
      push({
        url,
        kind: 'resource',
        name: resource.name,
        service: resource.service,
        identifier: resource.identifier,
      });
      continue;
    }
    const folderHash = url.match(/#folder(?:dir)?-([^?\s]+)/i);
    const website = url.match(/^qortal:\/\/WEBSITE\/([^/\s?#]+)/i);
    if (website && folderHash) {
      push({
        url,
        kind: 'webbuilder',
        name: decodeLinkPart(website[1]).trim(),
        identifier: decodeLinkPart(folderHash[1]).trim(),
        service: /#folderdir-/i.test(url) ? 'folderdir' : 'folder',
      });
    }
  }

  // Only ids written on their own: one inside a link is part of that link, and
  // taking it out would leave a broken one behind.
  const outsideLinks = source.replace(QORTAL_FIND_RE, ' ');
  for (const raw of outsideLinks.match(FILE_ID_FIND_RE) || []) {
    const identifier = raw.trim();
    if (!identifier) continue;
    push({
      url: identifier,
      kind: 'identifier',
      identifier,
      service: isQshareMetadataIdentifier(identifier) ? 'DOCUMENT' : undefined,
    });
  }

  return found;
}

export function parseQshareMetadata(
  data: unknown,
  publisher?: string,
  share?: { name?: string; identifier?: string }
): PostAttachment[] {
  if (!data || typeof data !== 'object') return [];
  const doc = data as {
    title?: unknown;
    files?: unknown;
    videoImage?: unknown;
    coverImage?: unknown;
    thumbnailHref?: unknown;
    thumbnail?: unknown;
  };
  if (!Array.isArray(doc.files)) return [];
  // The share's title names its one file; several go by their own names.
  const title =
    doc.files.length === 1 && typeof doc.title === 'string'
      ? doc.title.trim()
      : '';
  const shareIdentifier = isQshareMetadataIdentifier(share?.identifier || '')
    ? String(share?.identifier)
    : undefined;
  const shareName = String(share?.name || publisher || '').trim() || undefined;
  const cover =
    madeThumbnail(doc.thumbnail) ||
    thumbnailFromHref(
      typeof doc.videoImage === 'string' ? doc.videoImage : undefined
    ) ||
    thumbnailFromHref(
      typeof doc.coverImage === 'string' ? doc.coverImage : undefined
    ) ||
    thumbnailFromHref(
      typeof doc.thumbnailHref === 'string' ? doc.thumbnailHref : undefined
    );
  const coverDataUrl = [doc.videoImage, doc.coverImage, doc.thumbnailHref].find(
    (value): value is string =>
      typeof value === 'string' && value.startsWith('data:image/')
  );
  return doc.files
    .map((entry): PostAttachment | null => {
      if (!entry || typeof entry !== 'object') return null;
      const file = entry as Record<string, unknown>;
      const name = String(file.name || publisher || '').trim();
      const identifier = String(file.identifier || '').trim();
      const service = String(file.service || 'FILE').trim().toUpperCase();
      const filename = String(file.filename || identifier || 'file').trim();
      if (!name || !identifier) return null;
      const size = Number(file.size);
      const fileThumb = thumbnailFromHref(
        typeof file.thumbnailHref === 'string' ? file.thumbnailHref : undefined
      );
      return {
        name,
        service,
        identifier,
        filename,
        mimeType:
          String(file.mimetype || file.mimeType || '').trim() ||
          guessMimeFromFilename(filename),
        ...(Number.isFinite(size) && size > 0 ? { size } : {}),
        ...(title ? { title } : {}),
        source: 'qshare' as const,
        ...(shareIdentifier ? { shareIdentifier } : {}),
        ...(shareName ? { shareName } : {}),
        ...(fileThumb || cover ? { thumbnail: fileThumb || cover } : {}),
        ...(coverDataUrl ? { coverDataUrl } : {}),
      } satisfies PostAttachment;
    })
    .filter((item): item is PostAttachment => Boolean(item));
}

function newestSearchRow(rows: unknown[]): Record<string, unknown> | null {
  const parsed = (Array.isArray(rows) ? rows : [])
    .filter((row) => row && typeof row === 'object')
    .map((row) => row as Record<string, unknown>)
    .filter((row) => String(row.name || '').trim() && String(row.identifier || '').trim());
  if (!parsed.length) return null;
  return parsed.sort((a, b) => Number(b.created || 0) - Number(a.created || 0))[0];
}

async function qortalSearch(params: Record<string, unknown>): Promise<unknown[]> {
  if (typeof qortalRequest === 'function') {
    try {
      const rows = await qortalRequest({
        action: 'SEARCH_QDN_RESOURCES',
        limit: 8,
        reverse: true,
        mode: 'ALL',
        ...params,
      });
      return Array.isArray(rows) ? rows : [];
    } catch {
      /* fall through */
    }
  }

  const query = new URLSearchParams({
    limit: '8',
    reverse: 'true',
    mode: 'ALL',
  });
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    query.set(key.toLowerCase(), String(value));
  });
  const response = await fetch(`/arbitrary/resources/search?${query}`);
  if (!response.ok) return [];
  const data = await response.json();
  return Array.isArray(data) ? data : [];
}

async function fetchJsonResource(
  name: string,
  service: string,
  identifier: string
): Promise<unknown> {
  if (typeof qortalRequest === 'function') {
    try {
      return await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        name,
        service,
        identifier,
      });
    } catch {
      /* fall through */
    }
  }
  const response = await fetch(
    `/arbitrary/${encodeQdnSeg(service)}/${encodeQdnSeg(name)}/${encodeQdnSeg(identifier)}`
  );
  if (!response.ok) return null;
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function readResourceMeta(
  data: Record<string, unknown>,
  identifier: string
): Partial<PostAttachment> {
  const listed = Array.isArray(data.files) ? data.files : [];
  const fromList = typeof listed[0] === 'string' ? listed[0].trim() : '';
  const filename = String(data.filename || fromList || identifier).trim();
  const size = Number(data.size);
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  return {
    filename,
    mimeType:
      String(data.mimeType || data.mimetype || '').trim() ||
      guessMimeFromFilename(filename),
    ...(Number.isFinite(size) && size > 0 ? { size } : {}),
    ...(title ? { title } : {}),
  };
}

async function fetchResourceProperties(
  name: string,
  service: string,
  identifier: string
): Promise<Partial<PostAttachment>> {
  if (typeof qortalRequest === 'function') {
    try {
      const props = (await qortalRequest({
        action: 'GET_QDN_RESOURCE_PROPERTIES',
        name,
        service,
        identifier,
      })) as Record<string, unknown> | null;
      if (props && typeof props === 'object') {
        return readResourceMeta(props, identifier);
      }
    } catch {
      /* fall through */
    }
  }
  const paths = [
    `/arbitrary/resource/properties/${encodeQdnSeg(service)}/${encodeQdnSeg(name)}/${encodeQdnSeg(identifier)}`,
    `/arbitrary/metadata/${encodeQdnSeg(service)}/${encodeQdnSeg(name)}/${encodeQdnSeg(identifier)}`,
  ];
  for (const path of paths) {
    try {
      const response = await fetch(path);
      if (!response.ok) continue;
      const data = (await response.json()) as Record<string, unknown>;
      if (data && typeof data === 'object') return readResourceMeta(data, identifier);
    } catch {
      /* try the next source */
    }
  }
  return {
    filename: identifier,
    mimeType: guessMimeFromFilename(identifier),
  };
}

async function resolveMetadataDocument(
  name: string,
  identifier: string
): Promise<PostAttachment[]> {
  const data = await fetchJsonResource(name, 'DOCUMENT', identifier);
  const files = parseQshareMetadata(data, name, { name, identifier });
  if (files.length) return files;
  return [];
}

async function resolveNamedResource(
  name: string,
  service: string,
  identifier: string
): Promise<PostAttachment[]> {
  if (service === 'DOCUMENT' && isQshareMetadataIdentifier(identifier)) {
    const files = await resolveMetadataDocument(name, identifier);
    if (files.length) return files;
  }
  const props = await fetchResourceProperties(name, service, identifier);
  return [
    {
      name,
      service,
      identifier,
      filename: props.filename || identifier,
      mimeType: props.mimeType || guessMimeFromFilename(props.filename || identifier),
      ...(props.size ? { size: props.size } : {}),
      ...(props.title ? { title: props.title } : {}),
      source: identifier.startsWith(QSHARE_FILE_PREFIX) ? 'qshare' : 'qdn',
    },
  ];
}

function exactIdentifierRows(rows: unknown[], identifier: string) {
  const wanted = identifier.toLowerCase();
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (!row || typeof row !== 'object') return false;
    const id = String((row as Record<string, unknown>).identifier || '');
    return id.toLowerCase() === wanted;
  });
}

async function resolveBareIdentifier(identifier: string): Promise<PostAttachment[]> {
  if (isQshareMetadataIdentifier(identifier)) {
    const rows = await qortalSearch({
      service: 'DOCUMENT',
      identifier,
      exactMatch: true,
    });
    const row = newestSearchRow(rows);
    if (row) {
      const files = await resolveMetadataDocument(
        String(row.name),
        identifier
      );
      if (files.length) return files;
    }
  }

  // Core matches identifier as a prefix. Keep only the resource whose id is
  // the one that was pasted, on whatever service it was published under.
  const rows = await qortalSearch({
    identifier,
    limit: 20,
    exactMatch: true,
  });
  const row = newestSearchRow(exactIdentifierRows(rows, identifier));
  if (!row) return [];
  const name = String(row.name || '').trim();
  const service = String(row.service || 'FILE').trim().toUpperCase();
  const id = String(row.identifier || identifier).trim();
  if (!name || !id) return [];
  if (service === 'DOCUMENT' && isQshareMetadataIdentifier(id)) {
    const files = await resolveMetadataDocument(name, id);
    if (files.length) return files;
  }
  return resolveNamedResource(name, service, id);
}

export async function resolveAttachmentInput(
  input: string
): Promise<PostAttachment[]> {
  const raw = stripTrailingPunctuation(String(input || '').trim());
  if (!raw) return [];

  const embed = parseAttachmentEmbed(raw);
  if (embed) return [embed];

  const share = parseQshareShareLink(raw) || parseQTubeAlbumLink(raw);
  if (share) {
    const files = await resolveMetadataDocument(share.name, share.identifier);
    if (files.length) return files;
    return resolveNamedResource(share.name, 'DOCUMENT', share.identifier);
  }

  const manager = parseQmanagerFileLink(raw);
  if (manager) {
    return resolveNamedResource(manager.name, 'FILE', manager.identifier);
  }

  const resource = parseQdnResourceLink(raw);
  if (resource) {
    return resolveNamedResource(
      resource.name,
      resource.service,
      resource.identifier
    );
  }

  if (/WEBSITE/i.test(raw) && /#folder(?:dir)?-/i.test(raw)) {
    const { resolveWebBuilderFolderInput } = await import('./webBuilderFolders');
    const files = await resolveWebBuilderFolderInput(raw);
    if (files.length) return files;
  }

  if (isFileIdentifier(raw) || isBareQdnIdentifier(raw)) {
    return resolveBareIdentifier(raw);
  }

  const refs = findAttachmentRefsInText(raw);
  if (refs[0]) {
    return resolveAttachmentInput(refs[0].url);
  }

  return [];
}

/**
 * Posts made before each file of a share kept its own name gave them all the
 * share's title. Without it they go by their file names.
 */
function withoutSharedTitles(attachments: PostAttachment[]): PostAttachment[] {
  const keyOf = (item: PostAttachment) =>
    item.shareIdentifier && item.title
      ? `${item.shareName || item.name}\n${item.shareIdentifier}\n${item.title}`
      : '';
  const files = new Map<string, Set<string>>();
  for (const item of attachments) {
    const key = keyOf(item);
    if (!key) continue;
    files.set(key, (files.get(key) || new Set()).add(item.filename));
  }
  return attachments.map((item) => {
    if ((files.get(keyOf(item))?.size ?? 0) < 2) return item;
    const { title: _shared, ...rest } = item;
    return rest;
  });
}

export function collectPostAttachments(
  ...lists: Array<unknown>
): PostAttachment[] {
  const seen = new Set<string>();
  const attachments: PostAttachment[] = [];
  lists.forEach((list) => {
    (Array.isArray(list) ? list : []).forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const attachment = item as PostAttachment;
      if (!attachment.name || !attachment.identifier || !attachment.service) {
        return;
      }
      const key = attachmentKey(attachment);
      if (seen.has(key)) return;
      seen.add(key);
      const { coverDataUrl: _cover, ...persistable } = attachment;
      attachments.push({
        ...persistable,
        filename: attachment.filename || attachment.identifier,
        mimeType:
          attachment.mimeType || guessMimeFromFilename(attachment.filename),
      });
    });
  });
  return withoutSharedTitles(attachments);
}

export function attachmentsFromPostSources(options: {
  attachments?: unknown;
  text?: string;
  richText?: string;
} = {}): PostAttachment[] {
  const fromField = collectPostAttachments(options.attachments);
  const fromText = findAttachmentRefsInText(
    `${options.text || ''}\n${options.richText || ''}`
  )
    .map((ref) => parseAttachmentEmbed(ref.url))
    .filter((item): item is PostAttachment => Boolean(item));
  return collectPostAttachments(fromField, fromText);
}

export function collectAttachmentsFromMedia(
  media?: Array<{
    type?: string;
    existingAttachment?: PostAttachment | null;
  } | null>
): PostAttachment[] {
  return collectPostAttachments(
    (media || [])
      .filter((item) => item?.type === 'file')
      .map((item) => item?.existingAttachment)
  );
}

export function createLinkedAttachmentMedia(attachment: PostAttachment) {
  const mime = attachment.mimeType || guessMimeFromFilename(attachment.filename);
  const filename = humanizeAttachmentFilename(
    attachment.filename || attachment.identifier
  );
  const coverFile = attachment.coverDataUrl
    ? dataUrlToImageFile(attachment.coverDataUrl)
    : null;
  const coverPreview = coverFile ? URL.createObjectURL(coverFile) : '';
  const { coverDataUrl: _cover, ...existingAttachment } = attachment;
  return {
    type: 'file' as const,
    file: new File([], filename || 'file', { type: mime }),
    preview: coverPreview || attachmentThumbnailUrl(attachment.thumbnail) || '',
    existingAttachment: { ...existingAttachment, filename },
    sourceUrl: buildAttachmentEmbed({ ...existingAttachment, filename }),
    attachmentTitle: attachment.title || defaultAttachmentTitle(filename),
    attachmentFilename: filename,
    ...(coverFile
      ? { thumbnailFile: coverFile, thumbnailPreview: coverPreview }
      : {}),
  };
}

export function createUploadAttachmentMedia(options: {
  file: File;
  title?: string;
  filename?: string;
  thumbnailFile?: File;
  thumbnailPreview?: string;
  sharedThumbnailId?: string;
}) {
  const filename = humanizeAttachmentFilename(options.filename || options.file.name);
  return {
    type: 'file' as const,
    file: options.file,
    preview: options.thumbnailPreview || '',
    attachmentTitle: options.title || defaultAttachmentTitle(filename),
    attachmentFilename: filename,
    thumbnailFile: options.thumbnailFile,
    thumbnailPreview: options.thumbnailPreview,
    sharedThumbnailId: options.sharedThumbnailId,
  };
}

export function createSharedThumbnailId(): string {
  return `share_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Embed URLs to store on a post, one per attachment even if compose already had a link. */
export function publishedEmbedSourceUrls(
  media: Array<{ sourceUrl?: string } | null | undefined> | undefined,
  attachments: PostAttachment[] | undefined
): string[] {
  const attached = new Set((attachments || []).map((item) => attachmentKey(item)));
  const urls: string[] = [];
  const seen = new Set<string>();
  const push = (url: string) => {
    const trimmed = url.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    urls.push(trimmed);
  };
  for (const item of media || []) {
    const url = item?.sourceUrl || '';
    const parsed = parseAttachmentEmbed(url);
    if (parsed && attached.has(attachmentKey(parsed))) continue;
    push(url);
  }
  for (const url of collectAttachmentEmbedUrls(attachments)) push(url);
  return urls;
}

export function collectAttachmentEmbedUrls(
  attachments?: PostAttachment[]
): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const attachment of attachments || []) {
    const url = buildAttachmentEmbed(attachment);
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

export type QdnResourceProgress = {
  ready: boolean;
  percent: number;
  status: string;
};

/**
 * The pause between checks while the node unpacks a file it has whole
 * (DOWNLOADED, then BUILDING): that takes moments, not seconds.
 */
const UNPACK_POLL_MS = 150;

/**
 * Resolves true once the node can hand the file over: READY. A file only
 * DOWNLOADED, or BUILDING at 100%, is still being unpacked, and asking for it
 * then gets "not found", so a picture shown that early stays blank.
 */
export async function waitForQdnResource(
  name: string,
  service: string,
  identifier: string,
  options: {
    timeoutMs?: number;
    onProgress?: (progress: QdnResourceProgress) => void;
    /**
     * Statuses that mean the resource will not arrive, such as NOT_PUBLISHED,
     * or a test that answers this for each status the node reports.
     */
    giveUpOn?: readonly string[] | ((status: string) => boolean);
    /** Ends the wait early, resolving false: nobody needs the file any more. */
    signal?: AbortSignal;
    /** The pause after each status check, by check number. 800ms if left out. */
    pollDelayMs?: (check: number) => number;
  } = {}
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? 90_000;
  const { signal, giveUpOn = [] } = options;
  const givesUp =
    typeof giveUpOn === 'function'
      ? giveUpOn
      : (status: string) => giveUpOn.includes(status);
  const started = Date.now();
  const statusUrl = `/arbitrary/resource/status/${encodeQdnSeg(service)}/${encodeQdnSeg(name)}/${encodeQdnSeg(identifier)}?build=true`;
  const asyncUrl = qdnArbitraryUrl(name, service, identifier);
  const emit = (progress: QdnResourceProgress) => {
    options.onProgress?.(progress);
  };
  emit({ ready: false, percent: 0, status: '' });

  // HEAD only nudges the node: a GET here downloads a ready file whole, and
  // Qortal GO lists it as a second download that no SAVE_FILE ever claims.
  try {
    await fetch(asyncUrl, { method: 'HEAD', signal });
  } catch {
    /* node may still start the build from status */
  }

  for (let check = 0; Date.now() - started < timeoutMs; check += 1) {
    if (signal?.aborted) return false;
    let unpacking = false;
    try {
      const response = await fetch(statusUrl, { signal });
      if (response.ok) {
        const data = (await response.json()) as {
          status?: string;
          percentLoaded?: number;
        };
        const status = String(data.status || '').toUpperCase();
        const percent =
          typeof data.percentLoaded === 'number' &&
          Number.isFinite(data.percentLoaded)
            ? Math.max(0, Math.min(100, data.percentLoaded))
            : 0;
        const ready = status === 'READY';
        emit({
          ready,
          percent: ready ? 100 : percent,
          status,
        });
        if (ready) return true;
        if (givesUp(status)) return false;
        unpacking = status === 'DOWNLOADED' || status === 'BUILDING';
      }
    } catch {
      // An abort cuts the check short: the caller stopped, nothing failed.
      // Anything else is retried.
      if (signal?.aborted) return false;
    }
    const delay = options.pollDelayMs?.(check) ?? 800;
    await pauseUnlessAborted(
      unpacking ? Math.min(delay, UNPACK_POLL_MS) : delay,
      signal
    );
  }
  if (signal?.aborted) return false;
  emit({ ready: false, percent: 0, status: 'TIMEOUT' });
  return false;
}

/** Waits `ms`, or less when `signal` aborts first. */
function pauseUnlessAborted(ms: number, signal?: AbortSignal): Promise<void> {
  // An abort during the last check has already fired and would never wake it.
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const wake = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', wake);
      resolve();
    };
    const timer = window.setTimeout(wake, ms);
    signal?.addEventListener('abort', wake, { once: true });
  });
}

function encryptionFromAttachment(attachment?: {
  key?: string;
  iv?: string;
  mimeType?: string;
}) {
  if (!attachment?.key || !attachment.iv) return undefined;
  return {
    encryptionType: 'streamed-v1',
    key: attachment.key,
    iv: attachment.iv,
    mimeType: attachment.mimeType || 'application/octet-stream',
  };
}

// The last few files a player had to download whole, so Save reuses those
// exact bytes instead of fetching the resource a second time.
const recentQdnBlobs = new Map<string, Blob>();
const RECENT_QDN_BLOB_LIMIT = 2;

function qdnBlobKey(name: string, service: string, identifier: string) {
  return `${service}/${name}/${identifier}`;
}

export function rememberQdnBlob(
  name: string,
  service: string,
  identifier: string,
  blob: Blob
) {
  const key = qdnBlobKey(name, service, identifier);
  recentQdnBlobs.delete(key);
  recentQdnBlobs.set(key, blob);
  while (recentQdnBlobs.size > RECENT_QDN_BLOB_LIMIT) {
    const oldest = recentQdnBlobs.keys().next().value;
    if (oldest === undefined) break;
    recentQdnBlobs.delete(oldest);
  }
}

export function rememberedQdnBlob(
  name: string,
  service: string,
  identifier: string
): Blob | undefined {
  return recentQdnBlobs.get(qdnBlobKey(name, service, identifier));
}

export function typedQdnBlob(blob: Blob, mimeType?: string): Blob {
  const type = String(mimeType || '').trim();
  if (!type || blob.type === type) return blob;
  return new Blob([blob], { type });
}

/** Standard PDF header is `%PDF`. */
export async function blobHasPdfMagic(blob: Blob): Promise<boolean> {
  if (!blob || blob.size < 4) return false;
  const sniff = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  return (
    sniff[0] === 0x25 &&
    sniff[1] === 0x50 &&
    sniff[2] === 0x44 &&
    sniff[3] === 0x46
  );
}

export async function fetchQdnBlob(
  name: string,
  service: string,
  identifier: string,
  attachment?: { key?: string; iv?: string; mimeType?: string },
  options?: { onProgress?: (progress: QdnResourceProgress) => void }
): Promise<Blob> {
  await waitForQdnResource(name, service, identifier, {
    onProgress: options?.onProgress,
  });
  const encryption = encryptionFromAttachment(attachment);
  if (encryption && typeof qortalRequest === 'function') {
    try {
      const data = await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        name,
        service,
        identifier,
        encoding: 'base64',
        encryption,
      });
      if (typeof data === 'string' && data) {
        const binary = atob(data);
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        return typedQdnBlob(
          new Blob([bytes], {
            type: attachment?.mimeType || 'application/octet-stream',
          }),
          attachment?.mimeType
        );
      }
    } catch {
      /* fall through to HTTP */
    }
  }
  const response = await fetch(
    qdnArbitraryUrl(name, service, identifier, {
      async: false,
      key: attachment?.key,
    })
  );
  const fallback = response.ok
    ? response
    : await fetch(
        qdnArbitraryUrl(name, service, identifier, { key: attachment?.key })
      );
  if (!fallback.ok) {
    throw new FriendlyError("Couldn't load that file. Try again.");
  }
  return typedQdnBlob(await fallback.blob(), attachment?.mimeType);
}

export async function fetchQdnText(
  name: string,
  service: string,
  identifier: string,
  limit = 20_000,
  attachment?: { key?: string; iv?: string; mimeType?: string }
): Promise<string> {
  const blob = await fetchQdnBlob(name, service, identifier, attachment);
  const text = await blob.text();
  return text.slice(0, limit);
}
