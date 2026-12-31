import {
  objectToBase64,
  EnumCollisionStrength,
  QortalMetadata,
} from 'qapp-core';
import type { CarriedConversation } from './postConversation';
import {
  ENTITY_POST,
  ENTITY_ROOT,
  ENTITY_REPLY,
  ENTITY_REPLY_PRIVATE,
  ENTITY_REPOST,
  LIST_POSTS_FEED,
  QTUBE_VIDEO_BASE,
  GROUP_PRIVATE,
  GROUP_VIDEO_PRIVATE,
} from '../constants/qdn';
import {
  MAX_POST_GIFS,
  MAX_POST_IMAGES,
  MAX_POST_VIDEOS,
} from '../constants/media';
import { PostData } from '../components/Post';
import { pollImageChars, type PostPoll } from './polls';
import {
  collectLibraryGifsFromMedia,
  type PostLibraryGif,
} from './libraryGifs';
import type { QdnImageEmbed } from './qdnImageEmbeds';
import {
  applyQuitterCompatText,
  buildTorqPostLink,
  resolveCompatPublishedRichText,
} from './quitterCompat';
import { packHashtagKeywords } from './hashtagSearch';
import { withSearchText } from './postSearch';
import { mentionMarkers } from './mentionMarkers';
import { playableVideoMimeType, videoPublishFile } from './videoPlayback';
import {
  invalidateLikeSnapshot,
  invalidateQdnResource,
} from './qdnMemoryCache';
import { invalidateQdnSearchesForIdentifier } from './qdnResourceSearch';
import {
  buildQshareDescription,
  publishedEmbedSourceUrls,
  createQshareFileIdentifier,
  createQshareMetadataIdentifier,
  fileWithName,
  guessMimeFromFilename,
  QSHARE_FILE_PREFIX,
  sanitizePublishFilename,
  type PostAttachment,
} from './qdnAttachments';
import { prepareAttachmentThumbnail } from './attachmentThumbnail';
import { publishedPlainLinks } from './plainQortalLinks';
import { stripRemovedPostEmbeds } from './editedPostEmbeds';
import {
  buildRevVideoMetadata,
  isRevPostVideoIdentifier,
  readRevPostItems,
  revIsCovered,
  revPostLinks,
  revPostVideoIdentifier,
  type RevPostItem,
} from './revPost';
import { fetchRevDocument, revPosterIdentifier } from './revQdn';
import { extractRevHashtags } from './revLayers';
import Compressor from 'compressorjs';
import ShortUniqueId from 'short-unique-id';
import { FriendlyError } from './friendlyError';
import { encryptForGroup } from './groupEncryption';

// Initialize ShortUniqueId instances
const uid = new ShortUniqueId({ length: 8 }); // For video IDs
const shortuid = new ShortUniqueId({ length: 5 }); // For video codes
const qshareUid = new ShortUniqueId({ length: 6 });

/**
 * Convert Uint8Array to base64 string
 */
function bytesToBase64(bytes: Uint8Array): string {
  const binString = Array.from(bytes, (byte) =>
    String.fromCodePoint(byte)
  ).join('');
  return btoa(binString);
}

/**
 * Convert base64 string to Uint8Array
 */
export function base64ToBytes(base64: string): Uint8Array {
  const binString = atob(base64);
  return Uint8Array.from(binString, (char) => char.charCodeAt(0));
}

/**
 * Create encryption parameters (key and IV) for video encryption
 */
function createEncryptionParams() {
  // 32-byte AES-256 key
  const key = new Uint8Array(32);
  crypto.getRandomValues(key);
  // 16-byte IV (CTR initial counter)
  const iv = new Uint8Array(16);
  crypto.getRandomValues(iv);
  return { key, iv };
}

/**
 * Strip HTML tags from a string to get plain text
 */
/** A public upload's card choice, for its entry in the post. */
function uploadedVideoDisplay(
  attachment: Pick<MediaAttachment, 'videoDisplay'>
): Pick<PostVideo, 'display'> {
  return attachment.videoDisplay === 'card' ? { display: 'card' } : {};
}

export function stripHtmlTags(html: string): string {
  if (!html) return '';
  // Create a temporary div element to leverage browser's HTML parsing
  const temp = document.createElement('div');
  temp.innerHTML = html;
  return temp.textContent || temp.innerText || '';
}

export interface VideoMetadata {
  title: string;
  description: string;
  duration?: number;
  videoImage?: string; // Compressed base64 image
  extracts?: string[]; // 4 compressed base64 images
  category: number; // Required
  subcategory?: number;
}

export interface VideoMetadataDocument {
  title: string;
  version: number;
  fullDescription: string;
  htmlDescription: string;
  videoImage?: string; // base64 encoded thumbnail
  videoReference: {
    name: string;
    identifier: string;
    service: string;
  };
  extracts?: string[]; // Additional thumbnails/previews as base64
  commentsId?: string;
  category: number; // Required
  subcategory?: number;
  code?: string;
  videoType: string;
  filename: string;
  fileSize: number;
  duration: number;
}

export interface MediaAttachment {
  type: 'image' | 'video' | 'gif' | 'file';
  file: File;
  preview: string;
  videoMetadata?: VideoMetadata;
  // For existing videos when editing (not new uploads)
  existingVideo?: PostVideo;
  // Original Q-Tube / Subscreen URL so Quitter can still show a link
  sourceUrl?: string;
  libraryGif?: PostLibraryGif;
  /** A linked QDN picture (e.g. a Q-MEME meme); published as its link only. */
  qdnImage?: QdnImageEmbed;
  existingAttachment?: PostAttachment;
  attachmentTitle?: string;
  attachmentFilename?: string;
  thumbnailFile?: File;
  thumbnailPreview?: string;
  sharedThumbnailId?: string;
  /** A video uploaded with the post, to be shown as a Q-Tube card. */
  videoDisplay?: 'card';
}

export type { PostAttachment } from './qdnAttachments';

export interface PostLocation {
  name: string;
  identifier: string;
  service: string;
}

export interface RepostMetadata {
  originalPostName: string;
  originalPostIdentifier: string;
  originalPostService: string;
}

export interface PostImage {
  src: string; // Base64 encoded image
}

export interface PostVideo {
  identifier: string; // Reference to the video metadata document
  name: string;
  service: string;
  key?: string; // Base64 encoded encryption key (for private group posts)
  iv?: string; // Base64 encoded initialization vector (for private group posts)
  mimeType?: string; // MIME type of the video (e.g., 'video/mp4')
  /**
   * 'upload': uploaded with this post, so deleting the post deletes the
   * video. 'rev': a Rev's own video, which the post only points at; deleting
   * the post deletes only its small metadata document.
   */
  source?: 'upload' | 'rev';
  /**
   * A Q-Tube video (linked, or uploaded with a public post) the author chose
   * to show as a card: title, channel, description, likes and SuperLikes.
   * Without it the post shows the player.
   */
  display?: 'card';
}

export interface Post {
  text: string;
  timestamp: number;
  name: string;
  images?: PostImage[]; // Base64 encoded images (max MAX_POST_IMAGES)
  videos?: PostVideo[]; // Video references with metadata
  likes?: number;
  retweets?: number;
  replies?: number;
  isLiked?: boolean;
  isRetweeted?: boolean;
  location?: PostLocation; // Reference to the post being replied to (for replies)
  repostMetadata?: RepostMetadata; // Reference to the original post being reposted
  // Private group post fields
  groupId?: number; // Group ID for private group posts
  resourcesTypes?: string[]; // Types of resources (e.g., ['image', 'image', 'video'])
  encryptedContent?: string; // Encrypted post content for private group posts
  poll?: PostPoll;
  gifs?: PostLibraryGif[];
  attachments?: PostAttachment[];
  richText?: string;
  /**
   * Formatting for the copy written *under* a card embed. The lead block and
   * the continuation are separate editors, so they need separate HTML — one
   * combined string would render the continuation above the card.
   * Additive: older clients fall back to the plain text in `text`.
   */
  richTextAfter?: string;
  /** Qortal links the author kept as text instead of an embed card. */
  plainLinks?: string[];
  /**
   * The order of the cards, photos, files and the rest under the text, as
   * the author put them: see utils/postBlocks. Additive: other clients show
   * their own order.
   */
  layout?: string[];
  /**
   * A Rev post: the author's own Revs, shared to the feed. Their photos and
   * videos are in `text` and `videos` for every app; Torq shows the Revs.
   * Additive: see utils/revPost.
   */
  revs?: RevPostItem[];
}

export interface PostMetadata {
  service: 'DOCUMENT';
  identifier: string;
  name: string;
}

export interface PublishPostParams {
  text: string;
  media: MediaAttachment[];
  identifierOperations: any;
  addNewResources: any;
  userName: string;
  publishMultipleResources: (resources: any[]) => Promise<any>;
  updateNewResources: (resources: any[]) => void;
  groupId?: number; // Optional group ID for private posts
  poll?: PostPoll;
  richText?: string;
  richTextAfter?: string;
  plainLinks?: string[];
  layout?: string[];
  /** Your own Revs, making this a Rev post. Public posts only. */
  revs?: RevPostItem[];
  /**
   * An item's conversation the post brings in (utils/postConversation):
   * its comments are the post's replies. Public posts only. Null when the
   * writer left a card's comments out, so its links bring none in.
   */
  conversation?: CarriedConversation | null;
}

export interface PublishReplyParams {
  text: string;
  media: MediaAttachment[];
  identifierOperations: any;
  addNewResources: any;
  userName: string;
  replyToPostIdentifier: string; // The identifier of the post being replied to
  replyToPostName: string; // The name (author) of the post being replied to
  publishMultipleResources: (resources: any[]) => Promise<any>;
  groupId?: number; // Optional group ID for encrypted replies
  poll?: PostPoll;
  richText?: string;
  richTextAfter?: string;
  plainLinks?: string[];
  layout?: string[];
  /** More fields for a public reply, such as a SuperLike's tag. */
  extraData?: Record<string, unknown>;
  /** False leaves out the marker the parent's author is notified by. */
  notifyParent?: boolean;
  /** Other resources to publish in the same approval. */
  alsoPublish?: any[];
}

export interface PublishRepostParams {
  identifierOperations: any;
  addNewResources: any;
  userName: string;
  originalPost: PostData; // The complete post being reposted
}

/**
 * Convert a File or Blob to base64 string
 */
export async function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      // Remove the data URL prefix (e.g., "data:image/png;base64,")
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = (error) => reject(error);
  });
}

/**
 * qapp-core lists skip any QDN resource of 5 MiB or more. Quitter builds its
 * feed, profiles, and replies from those lists, so a bigger post never shows.
 */
export const QUITTER_MAX_POST_BYTES = 5 * 1024 * 1024;
/** Room kept for the text, links, poll, and other fields beside the photos. */
const POST_NON_IMAGE_RESERVE_BYTES = 256 * 1024;
/** Stronger settings, tried in turn, when a post's photos are too big. */
const IMAGE_FIT_STEPS = [
  { quality: 0.7, maxSide: 1600 },
  { quality: 0.6, maxSide: 1280 },
  { quality: 0.5, maxSide: 1024 },
  { quality: 0.4, maxSide: 800 },
];

// iOS WebKit cannot encode WebP: its canvas hands back a full-size PNG, which
// once pushed a post of six screenshots past Quitter's size limit.
let webpEncodes = true;

/** Test hook: forget what was learned about WebP support. */
export function resetImageEncoderSupport() {
  webpEncodes = true;
}

/**
 * Compress an image file before converting to base64
 *
 * @param image - The image file to compress
 * @param quality - Compression quality (0-1), default 0.75
 * @param maxWidth - Maximum width in pixels, default 1920
 * @param maxHeight - Maximum height in pixels, default unlimited
 * @returns Compressed image as Blob
 */
export async function compressImage(
  image: File | Blob,
  quality: number = 0.75,
  maxWidth: number = 1920,
  maxHeight: number = Infinity
): Promise<Blob> {
  const mimeType = webpEncodes ? 'image/webp' : 'image/jpeg';
  const result = await compressAs(image, {
    quality,
    maxWidth,
    maxHeight,
    mimeType,
  });
  if (
    mimeType === 'image/webp' &&
    result !== image &&
    result.type !== mimeType
  ) {
    webpEncodes = false;
    return compressAs(image, {
      quality,
      maxWidth,
      maxHeight,
      mimeType: 'image/jpeg',
    });
  }
  return result;
}

function compressAs(
  image: File | Blob,
  options: {
    quality: number;
    maxWidth: number;
    maxHeight: number;
    mimeType: string;
  }
): Promise<Blob> {
  const work = new Promise<Blob>((resolve, reject) => {
    new Compressor(image, {
      ...options,
      success(result) {
        resolve(result);
      },
      error(err) {
        console.error('Compression error:', err);
        reject(err);
      },
    });
  });
  const timeout = new Promise<never>((_, reject) => {
    window.setTimeout(() => reject(new Error('Compression timed out')), 4000);
  });
  return Promise.race([work, timeout]).catch((error) => {
    console.warn('Compression failed, using original image:', error);
    return image;
  });
}

/**
 * Base64 characters the photos may use so the post stays visible in Quitter.
 * Pictures on poll choices come out of the same room.
 */
export function postImageBudget(
  groupId?: number,
  poll?: PostPoll | null
): number {
  const room = QUITTER_MAX_POST_BYTES - POST_NON_IMAGE_RESERVE_BYTES;
  // Encrypted content is stored as base64 again, a third larger.
  const photos = groupId ? Math.floor((room * 3) / 4) : room;
  return Math.max(0, photos - pollImageChars(poll));
}

/**
 * Compress a post's photos, then shrink the largest ones further until they
 * fit `budget` base64 characters together.
 */
export async function compressPostImages(
  files: Array<File | Blob>,
  budget: number
): Promise<PostImage[]> {
  const encoded: string[] = [];
  for (const file of files) {
    encoded.push(await fileToBase64(await compressImage(file)));
  }
  const total = () => encoded.reduce((sum, src) => sum + src.length, 0);
  for (const step of IMAGE_FIT_STEPS) {
    if (total() <= budget) break;
    const share = budget / files.length;
    for (let i = 0; i < files.length; i++) {
      if (encoded[i].length <= share) continue;
      encoded[i] = await fileToBase64(
        await compressImage(files[i], step.quality, step.maxSide, step.maxSide)
      );
    }
  }
  if (total() > budget) {
    throw new FriendlyError(
      'These photos are too large to post together. Remove a photo and try again.'
    );
  }
  return encoded.map((src) => ({ src }));
}

/** Refuse a post that Quitter would silently leave out of its feed. */
function assertQuitterPostSize(postBase64: string) {
  const bytes = Math.ceil((postBase64.length * 3) / 4);
  if (bytes >= QUITTER_MAX_POST_BYTES) {
    throw new FriendlyError(
      'This post is over 5 MB, so Quitter would not show it. Shorten it or remove a photo.'
    );
  }
}

/**
 * Convert base64 to object
 */
export function base64ToObject<T>(base64: string): T {
  const jsonString = decodeURIComponent(escape(atob(base64)));
  return JSON.parse(jsonString);
}

export function stringToBase64(str: string): string {
  return btoa(unescape(encodeURIComponent(str)));
}

async function thumbnailPublishFile(file: File): Promise<File> {
  return prepareAttachmentThumbnail(file);
}

function persistableAttachment(attachment: PostAttachment): PostAttachment {
  const { coverDataUrl: _cover, ...rest } = attachment;
  return rest;
}

/**
 * A group post's media is encrypted, but each resource's title, description
 * and file name are public on QDN. Those stay plain words ("video", "file"),
 * and only the post's own resource keeps its description (a reply mark).
 * The real names travel inside the encrypted post.
 */
export function hideGroupResourceNames(
  resources: Array<Record<string, unknown>>,
  postIdentifier: string
): void {
  for (const resource of resources) {
    if (!resource || resource.identifier === postIdentifier) continue;
    delete resource.title;
    delete resource.description;
    delete resource.tag1;
    if (typeof resource.filename === 'string') {
      const ext = /\.[a-z0-9]{1,8}$/i.exec(resource.filename)?.[0] ?? '';
      const word = resource.service === 'VIDEO' ? 'video' : 'file';
      resource.filename = `${word}${ext.toLowerCase()}`;
    }
  }
}

async function publishQshareCatalog(
  uploaded: PostAttachment[],
  userName: string,
  resources: any[],
  groupId?: number,
  share?: { postText?: string; postLink?: string }
): Promise<void> {
  if (groupId || uploaded.length === 0) return;
  const title = uploaded[0].title || uploaded[0].filename || 'Files';
  const idMeta = qshareUid.rnd();
  const identifier = createQshareMetadataIdentifier(title, idMeta);
  const described = buildQshareDescription({
    title,
    postText: share?.postText,
    postLink: share?.postLink,
  });
  const cover = uploaded.find((item) => item.thumbnail)?.thumbnail;
  const videoImage = cover
    ? `qortal://${cover.service}/${encodeURIComponent(cover.name)}/${encodeURIComponent(cover.identifier)}`
    : undefined;
  const fileObject = {
    title,
    version: 1,
    fullDescription: described.body,
    htmlDescription: described.body,
    commentsId: `${QSHARE_FILE_PREFIX}_cm_${idMeta}`,
    files: uploaded.map((file) => ({
      filename: file.filename,
      identifier: file.identifier,
      name: file.name,
      service: file.service,
      mimetype: file.mimeType,
      size: file.size,
    })),
    ...(videoImage ? { videoImage } : {}),
  };
  resources.push({
    identifier,
    service: 'DOCUMENT',
    base64: await objectToBase64(fileObject),
    name: userName,
    title: title.slice(0, 50),
    description: described.resource,
    filename: 'video_metadata.json',
    tag1: QSHARE_FILE_PREFIX,
  });
  for (const attachment of uploaded) {
    attachment.shareIdentifier = identifier;
    attachment.shareName = userName;
    attachment.source = attachment.source || 'upload';
  }
}

async function preparePublishedAttachments(
  media: MediaAttachment[],
  userName: string,
  resources: any[],
  groupId?: number,
  share?: { postText?: string; postLink?: string }
): Promise<PostAttachment[]> {
  const fileMedia = media.filter((item) => item.type === 'file');
  const sharedThumbs = new Map<
    string,
    NonNullable<PostAttachment['thumbnail']>
  >();

  const resolveThumbnail = async (
    item: MediaAttachment,
    fallbackId: string,
    title: string
  ): Promise<PostAttachment['thumbnail'] | undefined> => {
    // A cover would be a plain picture anyone can open, so a group's files
    // go without one.
    if (!item.thumbnailFile || groupId) {
      return item.existingAttachment?.thumbnail;
    }
    const shareKey = item.sharedThumbnailId || `unique:${fallbackId}`;
    const existing = sharedThumbs.get(shareKey);
    if (existing) return existing;
    let thumbFile: File;
    try {
      thumbFile = await thumbnailPublishFile(item.thumbnailFile);
    } catch (error) {
      console.warn('Attachment thumbnail skipped:', error);
      return item.existingAttachment?.thumbnail;
    }
    const defaultThumbId = item.sharedThumbnailId
      ? `torq_thumb_${item.sharedThumbnailId}`
      : `${fallbackId}_thumb`;
    const previous = item.existingAttachment?.thumbnail;
    // Reusing the old cover's identifier on an edit leaves feeds showing the
    // cached old picture, so a replaced cover gets an identifier of its own.
    const thumbId =
      previous?.identifier === defaultThumbId && previous.name === userName
        ? `${fallbackId.slice(0, 50)}_t${Date.now().toString(36)}`
        : defaultThumbId;
    resources.push({
      identifier: thumbId,
      service: 'IMAGE',
      file: thumbFile,
      name: userName,
      title: `${title.slice(0, 40)} cover`,
      filename: thumbFile.name || 'cover.jpg',
    });
    const thumbnail = {
      name: userName,
      service: 'IMAGE' as const,
      identifier: thumbId,
    };
    sharedThumbs.set(shareKey, thumbnail);
    return thumbnail;
  };

  const attachments: PostAttachment[] = [];
  for (const item of fileMedia) {
    if (item.existingAttachment) {
      const title =
        item.attachmentTitle ||
        item.existingAttachment.title ||
        item.existingAttachment.filename;
      const filename = sanitizePublishFilename(
        item.attachmentFilename || item.existingAttachment.filename
      );
      const thumbnail = await resolveThumbnail(
        item,
        item.existingAttachment.identifier,
        title
      );
      attachments.push(
        persistableAttachment({
          ...item.existingAttachment,
          filename,
          ...(item.attachmentTitle ? { title: item.attachmentTitle } : {}),
          ...(thumbnail ? { thumbnail } : {}),
        })
      );
      continue;
    }

    const title = item.attachmentTitle || item.file.name;
    const filename = sanitizePublishFilename(
      item.attachmentFilename || item.file.name
    );
    const publishFile = fileWithName(item.file, filename);
    // A group file's identifier would show its title, so it says "file".
    const identifier = createQshareFileIdentifier(
      groupId ? 'file' : title,
      qshareUid.rnd()
    );
    const service = 'FILE';
    const mimeType = publishFile.type || guessMimeFromFilename(filename);
    let encryptionKey: string | undefined;
    let encryptionIv: string | undefined;
    if (groupId) {
      const { key, iv } = createEncryptionParams();
      encryptionKey = bytesToBase64(key);
      encryptionIv = bytesToBase64(iv);
    }

    const fileResource: Record<string, unknown> = {
      identifier,
      service,
      file: publishFile,
      name: userName,
      title: title.slice(0, 50),
      filename,
    };
    if (!groupId) {
      fileResource.tag1 = QSHARE_FILE_PREFIX;
      fileResource.description = buildQshareDescription({
        title,
        postText: share?.postText,
        postLink: share?.postLink,
      }).resource;
    }
    if (groupId && encryptionKey && encryptionIv) {
      fileResource.encryption = {
        encryptionType: 'streamed-v1',
        iv: encryptionIv,
        key: encryptionKey,
      };
    }
    resources.push(fileResource);

    const thumbnail = await resolveThumbnail(item, identifier, title);

    attachments.push({
      name: userName,
      service,
      identifier,
      filename,
      mimeType,
      size: publishFile.size,
      title,
      source: 'upload',
      ...(thumbnail ? { thumbnail } : {}),
      ...(encryptionKey ? { key: encryptionKey } : {}),
      ...(encryptionIv ? { iv: encryptionIv } : {}),
    });
  }

  await publishQshareCatalog(
    attachments.filter(
      (item) => item.source === 'upload' && !item.shareIdentifier
    ),
    userName,
    resources,
    groupId,
    share
  );

  return attachments;
}

function attachmentResourceTypes(attachments: PostAttachment[]): string[] {
  return attachments.map((attachment) =>
    attachment.service === 'AUDIO' ||
    String(attachment.mimeType || '').startsWith('audio/')
      ? 'audio'
      : 'file'
  );
}

/**
 * Publish a post with media attachments to the Qortal blockchain
 *
 * This function stores images as base64 inside the post:
 * 1. Converts image files to base64 (max 10 images)
 * 2. Publishes videos as separate QDN resources (VIDEO service)
 * 3. Publishes the post metadata as a DOCUMENT resource
 *
 * @param params - Publishing parameters including text, media, and user info
 * @returns The identifier of the published post
 */
/** A small copy of a Rev's poster for its video stub, or nothing. */
async function revVideoPoster(item: RevPostItem): Promise<string | undefined> {
  try {
    // Loaded when needed: the post card loader reads posts itself.
    const { makePostThumbnail } = await import('./revPostCard');
    const { qdnArbitraryUrl } = await import('./qdnAttachments');
    return await makePostThumbnail(
      qdnArbitraryUrl(item.name, 'IMAGE', revPosterIdentifier(item.identifier))
    );
  } catch {
    return undefined;
  }
}

/**
 * What a Rev post needs from its Revs' documents, each read once:
 * - `covered`: the Revs with text, stickers or a drawing over their photo or
 *   video (or whose document can't be read). Other apps would show those
 *   bare, so the post gives them no photo link or video stub of their own.
 * - `hashtags`: the #tags their captions carry, so the post is found under
 *   those tags as the Revs are.
 */
async function readPostRevs(
  items: RevPostItem[]
): Promise<{ covered: Set<string>; hashtags: string[] }> {
  const documents = await Promise.all(
    items.map((item) => fetchRevDocument(item.name, item.identifier))
  );
  return {
    covered: new Set(
      items
        .filter((_, index) => revIsCovered(documents[index]))
        .map((item) => item.identifier)
    ),
    hashtags: extractRevHashtags(
      documents.flatMap((document) => document?.layers ?? [])
    ),
  };
}

/**
 * Each video Rev's metadata document, pointing at the Rev's own video, and
 * the post's reference to it. Q-Tube never lists these: no prefix, no tag.
 */
async function prepareRevPostVideos(items: RevPostItem[], userName: string) {
  const videos = items.filter((item) => item.type === 'video');
  return Promise.all(
    videos.map(async (item) => {
      const identifier = revPostVideoIdentifier(uid.rnd());
      const metadata = buildRevVideoMetadata(item, await revVideoPoster(item));
      return {
        resource: {
          identifier,
          service: 'DOCUMENT',
          base64: await objectToBase64(metadata),
          name: userName,
          title: 'Rev',
          filename: 'video_metadata.json',
        },
        temp: {
          qortalMetadata: {
            name: userName,
            service: 'DOCUMENT',
            identifier,
            created: Date.now(),
          },
          data: metadata,
        },
        video: {
          identifier,
          service: 'DOCUMENT',
          name: userName,
          mimeType: metadata.videoType,
          source: 'rev',
        } satisfies PostVideo,
      };
    })
  );
}

export async function publishPost({
  text,
  media,
  identifierOperations,
  addNewResources,
  userName,
  publishMultipleResources,
  updateNewResources,
  groupId,
  poll,
  richText,
  richTextAfter,
  plainLinks,
  layout,
  revs,
  conversation,
}: PublishPostParams): Promise<string> {
  try {
    if (!userName) {
      throw new Error('A Qortal name is required to publish');
    }
    const revItems = readRevPostItems({ name: userName, revs });
    if (revItems.length && groupId) {
      throw new FriendlyError(
        'Revs are shared to the public feed, not to a group.'
      );
    }

    // Generate unique identifier for the post
    // For private group posts, use GROUP_PRIVATE as parent and groupId as child
    const parentEntity = groupId ? GROUP_PRIVATE : ENTITY_ROOT;
    const childEntity = groupId ? groupId.toString() : ENTITY_POST;

    const postIdentifier = await identifierOperations.buildIdentifier(
      groupId ? childEntity : ENTITY_POST,
      parentEntity,
      false,
      groupId ? parentEntity : null
    );
    if (!postIdentifier) {
      throw new Error('Failed to create post identifier');
    }

    const resources: any[] = [];
    const videoTempResources: any[] = [];
    const images: PostImage[] = [];
    const videos: PostVideo[] = [];

    // Separate images and videos
    const imageMedia = media.filter((m) => m.type === 'image');
    const videoMedia = media.filter((m) => m.type === 'video');
    const gifs = collectLibraryGifsFromMedia(media);
    const attachments = await preparePublishedAttachments(
      media,
      userName,
      resources,
      groupId,
      {
        postText: text,
        postLink: buildTorqPostLink(userName, postIdentifier),
      }
    );

    if (imageMedia.length > MAX_POST_IMAGES) {
      throw new FriendlyError(
        `Maximum ${MAX_POST_IMAGES} images allowed per post`
      );
    }

    // Enforce max 1 video
    if (videoMedia.length > MAX_POST_VIDEOS) {
      throw new FriendlyError('Maximum 1 video allowed per post');
    }

    if (gifs.length > MAX_POST_GIFS) {
      throw new FriendlyError(`Maximum ${MAX_POST_GIFS} GIFs allowed per post`);
    }

    const referencedVideos = videoMedia
      .filter((attachment) => attachment.existingVideo)
      .map((attachment) => attachment.existingVideo!);
    const uploadVideos = videoMedia.filter(
      (attachment) => !attachment.existingVideo
    );

    // Compress and convert images to base64 and store in post
    images.push(
      ...(await compressPostImages(
        imageMedia.map((attachment) => attachment.file),
        postImageBudget(groupId, poll)
      ))
    );

    videos.push(...referencedVideos);

    // Process new video uploads - each gets TWO resources:
    // 1. VIDEO resource for the actual video file
    // 2. DOCUMENT resource for the metadata
    for (let i = 0; i < uploadVideos.length; i++) {
      const attachment = uploadVideos[i];

      if (!attachment.videoMetadata) {
        throw new Error('Video metadata is required');
      }

      // Sanitize the video title for use in identifier
      const sanitizeTitle = attachment.videoMetadata.title
        .replace(/[^a-zA-Z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim()
        .toLowerCase();

      // Generate a unique ID for this video
      const id = uid.rnd();

      // Create identifier for the video file
      // For private group videos, use GROUP_VIDEO_PRIVATE structure
      // For public videos, use QTUBE_VIDEO_BASE
      let videoIdentifier: string;
      let metadataIdentifier: string;

      if (groupId) {
        // Private group video - use GROUP_VIDEO_PRIVATE structure
        const videoParentEntity = GROUP_VIDEO_PRIVATE;
        const videoChildEntity = groupId.toString();
        videoIdentifier = await identifierOperations.buildIdentifier(
          videoChildEntity,
          videoParentEntity,
          false,
          videoParentEntity
        );
        metadataIdentifier = videoIdentifier;
      } else {
        // Public video - use QTUBE_VIDEO_BASE
        videoIdentifier = `${QTUBE_VIDEO_BASE}${sanitizeTitle.slice(0, 30)}_${id}`;
        metadataIdentifier = `${videoIdentifier}_metadata`;
      }

      // Generate a short unique code for the video (5 characters)
      const videoCode = shortuid.rnd();

      // Generate comments identifier for the video
      const commentsId = groupId ? '' : `${QTUBE_VIDEO_BASE}_cm_${id}`;

      // Create video metadata document
      // videoImage and extracts are already compressed and provided by the dialog

      const videoMetadataDoc: VideoMetadataDocument = {
        title: attachment.videoMetadata.title,
        version: 1,
        htmlDescription: attachment.videoMetadata.description || '',
        fullDescription: stripHtmlTags(
          attachment.videoMetadata.description || ''
        ),
        videoReference: {
          name: userName,
          identifier: videoIdentifier,
          service: 'VIDEO',
        },
        commentsId,
        code: videoCode,
        videoType: playableVideoMimeType(
          attachment.file.type,
          attachment.file.name
        ),
        filename: attachment.file.name,
        fileSize: attachment.file.size,
        duration: attachment.videoMetadata.duration || 0,
        category: attachment.videoMetadata.category,
        ...(attachment.videoMetadata.videoImage && {
          videoImage: attachment.videoMetadata.videoImage,
        }),
        ...(attachment.videoMetadata.extracts &&
          attachment.videoMetadata.extracts.length > 0 && {
            extracts: attachment.videoMetadata.extracts,
          }),
        ...(attachment.videoMetadata.subcategory && {
          subcategory: attachment.videoMetadata.subcategory,
        }),
      };

      // Create metadata description with category info
      const subcategoryStr = attachment.videoMetadata.subcategory || '';
      const fullDescriptionText = stripHtmlTags(
        attachment.videoMetadata.description || ''
      );
      const metadescription =
        `**category:${attachment.videoMetadata.category};subcategory:${subcategoryStr};code:${videoCode}**` +
        fullDescriptionText.slice(0, 150);

      // Convert metadata to base64
      let metadataBase64 = await objectToBase64(videoMetadataDoc);

      // Generate encryption parameters for private group videos
      let encryptionKey: string | undefined;
      let encryptionIv: string | undefined;
      if (groupId) {
        const { key, iv } = createEncryptionParams();
        encryptionKey = bytesToBase64(key);
        encryptionIv = bytesToBase64(iv);

        // Encrypt the video metadata for private groups
        metadataBase64 = await encryptForGroup(groupId, metadataBase64);
      }

      // Add video file resource to publish queue (with additional metadata)
      // Only add tag1 for public videos (not private group videos)
      const videoResource: any = {
        identifier: videoIdentifier,
        service: 'VIDEO',
        file: videoPublishFile(attachment.file),
        name: userName,
        title: attachment.videoMetadata.title.slice(0, 50),
        description: metadescription,
        filename: attachment.file.name,
      };
      if (!groupId) {
        videoResource.tag1 = QTUBE_VIDEO_BASE;
      } else {
        // Add encryption parameters for private group videos
        videoResource.encryption = {
          encryptionType: 'streamed-v1',
          iv: encryptionIv,
          key: encryptionKey,
        };
      }
      resources.push(videoResource);

      videoTempResources.push({
        qortalMetadata: {
          name: userName,
          service: 'DOCUMENT',
          identifier: metadataIdentifier,
          created: Date.now(),
        },
        data: groupId ? metadataBase64 : videoMetadataDoc,
      });

      // Add metadata document resource to publish queue
      // Only add tag1 and code for public videos
      const metadataResource: any = {
        identifier: metadataIdentifier,
        service: 'DOCUMENT',
        base64: metadataBase64,
        name: userName,
        title: attachment.videoMetadata.title.slice(0, 50),
        description: metadescription,
        filename: 'video_metadata.json',
      };
      if (!groupId) {
        metadataResource.tag1 = QTUBE_VIDEO_BASE;
        metadataResource.code = videoCode;
      }
      resources.push(metadataResource);

      // Store reference to the metadata document in the post
      // For private group posts, add encryption key and IV (use the same ones generated above)
      if (groupId) {
        videos.push({
          identifier: metadataIdentifier,
          service: 'DOCUMENT',
          name: userName,
          key: encryptionKey,
          iv: encryptionIv,
          mimeType: playableVideoMimeType(
            attachment.file.type,
            attachment.file.name
          ),
          source: 'upload',
        });
      } else {
        videos.push({
          identifier: metadataIdentifier,
          service: 'DOCUMENT',
          name: userName,
          mimeType: playableVideoMimeType(
            attachment.file.type,
            attachment.file.name
          ),
          source: 'upload',
          ...uploadedVideoDisplay(attachment),
        });
      }
    }

    // A Rev post points at each Rev's own video; nothing is uploaded again.
    // A covered Rev's video would play bare in other apps: it gets none.
    const { covered, hashtags: revHashtags } = await readPostRevs(revItems);
    const revVideos = await prepareRevPostVideos(
      revItems.filter((item) => !covered.has(item.identifier)),
      userName
    );
    for (const video of revVideos) {
      resources.push(video.resource);
      videoTempResources.push(video.temp);
      videos.push(video.video);
    }

    const publishedText = applyQuitterCompatText({
      text,
      name: userName,
      identifier: postIdentifier,
      poll,
      imageCount: images.length,
      gifCount: gifs.length,
      attachmentCount: attachments.length,
      sourceUrls: [
        ...publishedEmbedSourceUrls(media, attachments),
        ...revPostLinks(revItems, covered),
      ],
    });
    const publishedRichText = resolveCompatPublishedRichText(richText, {
      postName: userName,
      postIdentifier,
      hasPoll: Boolean(poll),
      hasEmbeddedVideo: videos.length > 0,
      hasEmbeddedGif: gifs.length > 0,
      hasEmbeddedAttachment: attachments.length > 0,
      imageCount: images.length,
      plainLinks,
    });
    // The continuation keeps its own HTML so it can render under the card.
    const publishedRichTextAfter = resolveCompatPublishedRichText(
      richTextAfter,
      {
        postName: userName,
        postIdentifier,
        hasPoll: Boolean(poll),
        hasEmbeddedVideo: videos.length > 0,
        hasEmbeddedGif: gifs.length > 0,
        hasEmbeddedAttachment: attachments.length > 0,
        imageCount: images.length,
        plainLinks,
      }
    );
    const keptPlainLinks = publishedPlainLinks(plainLinks, publishedText);

    // Create post metadata
    let post: Post;

    // Handle private group posts with encryption
    if (groupId) {
      // Build resourcesTypes array from media
      const resourcesTypes: string[] = [];
      imageMedia.forEach(() => resourcesTypes.push('image'));
      videoMedia.forEach(() => resourcesTypes.push('video'));
      gifs.forEach(() => resourcesTypes.push('gif'));
      resourcesTypes.push(...attachmentResourceTypes(attachments));

      // Create the content to be encrypted (text + media)
      const contentToEncrypt = {
        text: publishedText,
        ...(images.length > 0 && { images }),
        ...(videos.length > 0 && { videos }),
        ...(gifs.length > 0 && { gifs }),
        ...(attachments.length > 0 && { attachments }),
        ...(poll && { poll }),
        ...(publishedRichText && { richText: publishedRichText }),
        ...(publishedRichTextAfter && {
          richTextAfter: publishedRichTextAfter,
        }),
        ...(keptPlainLinks && { plainLinks: keptPlainLinks }),
        ...(layout?.length ? { layout } : {}),
      };

      // Convert to base64 for encryption
      const contentBase64 = await objectToBase64(contentToEncrypt);

      // Encrypt the content using the group's encryption keys
      const encryptedContent = await encryptForGroup(groupId, contentBase64);
      post = {
        text: '', // Empty text for encrypted posts
        timestamp: Date.now(),
        name: userName,
        groupId,
        resourcesTypes,
        encryptedContent,
      };
    } else {
      // Standard public post
      post = {
        text: publishedText,
        timestamp: Date.now(),
        name: userName,
        ...(images.length > 0 && { images }),
        ...(videos.length > 0 && { videos }),
        ...(gifs.length > 0 && { gifs }),
        ...(attachments.length > 0 && { attachments }),
        ...(poll && { poll }),
        ...(publishedRichText && { richText: publishedRichText }),
        ...(publishedRichTextAfter && {
          richTextAfter: publishedRichTextAfter,
        }),
        ...(keptPlainLinks && { plainLinks: keptPlainLinks }),
        ...(layout?.length ? { layout } : {}),
        ...(revItems.length > 0 && { revs: revItems }),
        ...(conversation?.subject
          ? {
              conversation: {
                subject: conversation.subject,
                ...(conversation.publisher
                  ? { publisher: conversation.publisher }
                  : {}),
              },
            }
          : // Its writer left a card's comments out: its links bring none.
            conversation === null
            ? { conversation: null }
            : {}),
      };
    }

    // Extract hashtags from post text. Packed after the marks so they fit.
    // A group post's description is public: it would give away what the
    // encrypted post says, so it carries no hashtags or mentions. A Rev
    // post adds the tags written on its Revs, so it is found under them.
    const hashtagMatches = groupId
      ? []
      : [...(text.match(/#\w+/g) ?? []), ...revHashtags];

    // Who it concerns: the first person it mentions (only that one, so
    // hashtags still fit), and whoever owns the Q-App and website it opens.
    const markers = groupId
      ? []
      : await mentionMarkers(text, {
          author: userName,
          hash: (value) =>
            identifierOperations.hashString(value, EnumCollisionStrength.HIGH),
        });

    const keywordString = packHashtagKeywords(hashtagMatches, markers);

    // Convert post metadata to base64
    const postBase64 = await objectToBase64(post);
    assertQuitterPostSize(postBase64);

    // Add post metadata resource
    const postResource: any = {
      identifier: postIdentifier,
      service: 'DOCUMENT',
      base64: postBase64,
      name: userName,
    };

    // Build description with hashtags and @ mention
    const descriptionParts: string[] = [];
    if (keywordString) {
      descriptionParts.push(keywordString);
    }
    descriptionParts.push(...markers);

    // Then the start of the text, so word search finds the post. A group
    // post's description stays bare: anyone can read it.
    const description = groupId
      ? descriptionParts.join(',')
      : withSearchText(descriptionParts.join(','), text);
    if (description) {
      postResource.description = description;
    }

    resources.push(postResource);
    if (groupId) hideGroupResourceNames(resources, postIdentifier);

    // Publish all resources (videos + post metadata) in a single transaction
    await publishMultipleResources(resources);

    // Update local publish state
    addNewResources(LIST_POSTS_FEED, [
      {
        qortalMetadata: {
          name: userName,
          service: 'DOCUMENT',
          identifier: postIdentifier,
          created: Date.now(),
        },
        data: post,
      },
    ]);

    updateNewResources([...videoTempResources]);

    return postIdentifier;
  } catch (error) {
    console.error('Error publishing post:', error);
    throw error;
  }
}

/**
 * Publish a reply to a post with media attachments to the Qortal blockchain
 *
 * This function is similar to publishPost but creates a reply instead:
 * 1. Uses ENTITY_REPLY instead of ENTITY_POST
 * 2. Uses the replied-to post's identifier as the parent instead of ENTITY_ROOT
 * 3. Stores images as base64 inside the reply (max 10 images)
 * 4. Publishes videos as separate QDN resources (VIDEO service)
 * 5. Publishes the reply metadata as a DOCUMENT resource
 *
 * @param params - Publishing parameters including text, media, user info, and reply target
 * @returns The identifier of the published reply
 */
export async function publishReply({
  text,
  media,
  identifierOperations,
  addNewResources,
  userName,
  replyToPostIdentifier,
  replyToPostName,
  publishMultipleResources,
  groupId,
  poll,
  richText,
  richTextAfter,
  plainLinks,
  layout,
  extraData,
  notifyParent = true,
  alsoPublish = [],
}: PublishReplyParams): Promise<string> {
  try {
    if (!userName) {
      throw new Error('A Qortal name is required to publish');
    }

    if (!replyToPostIdentifier) {
      throw new Error('Reply target post identifier is required');
    }

    if (!replyToPostName) {
      throw new Error('Reply target post name is required');
    }

    // Generate unique identifier for the reply
    // For encrypted replies (when groupId is provided), use ENTITY_REPLY_PRIVATE
    // Otherwise, use ENTITY_REPLY with the replied-to post's identifier as parent
    const replyIdentifier = await identifierOperations.buildIdentifier(
      groupId ? ENTITY_REPLY_PRIVATE : ENTITY_REPLY,
      replyToPostIdentifier
    );
    if (!replyIdentifier) {
      throw new Error('Failed to create reply identifier');
    }

    const resources: any[] = [];
    const images: PostImage[] = [];
    const videos: PostVideo[] = [];

    // Separate images and videos
    const imageMedia = media.filter((m) => m.type === 'image');
    const videoMedia = media.filter((m) => m.type === 'video');
    const gifs = collectLibraryGifsFromMedia(media);
    const attachments = await preparePublishedAttachments(
      media,
      userName,
      resources,
      groupId,
      {
        postText: text,
        postLink: buildTorqPostLink(userName, replyIdentifier),
      }
    );

    if (imageMedia.length > MAX_POST_IMAGES) {
      throw new FriendlyError(
        `Maximum ${MAX_POST_IMAGES} images allowed per reply`
      );
    }

    // Enforce max 1 video
    if (videoMedia.length > 1) {
      throw new FriendlyError('Maximum 1 video allowed per reply');
    }

    if (gifs.length > MAX_POST_GIFS) {
      throw new FriendlyError(
        `Maximum ${MAX_POST_GIFS} GIFs allowed per reply`
      );
    }

    const referencedVideos = videoMedia
      .filter((attachment) => attachment.existingVideo)
      .map((attachment) => attachment.existingVideo!);
    const uploadVideos = videoMedia.filter(
      (attachment) => !attachment.existingVideo
    );

    // Compress and convert images to base64 and store in reply
    images.push(
      ...(await compressPostImages(
        imageMedia.map((attachment) => attachment.file),
        postImageBudget(groupId, poll)
      ))
    );

    videos.push(...referencedVideos);

    // Process new video uploads - each gets TWO resources:
    // 1. VIDEO resource for the actual video file
    // 2. DOCUMENT resource for the metadata
    for (let i = 0; i < uploadVideos.length; i++) {
      const attachment = uploadVideos[i];

      if (!attachment.videoMetadata) {
        throw new Error('Video metadata is required');
      }

      // Sanitize the video title for use in identifier
      const sanitizeTitle = attachment.videoMetadata.title
        .replace(/[^a-zA-Z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim()
        .toLowerCase();

      // Generate a unique ID for this video
      const id = uid.rnd();

      // Create identifier for the video file
      // For encrypted reply videos (groupId provided), use GROUP_VIDEO_PRIVATE structure
      // For public reply videos, use QTUBE_VIDEO_BASE
      let videoIdentifier: string;
      let metadataIdentifier: string;

      if (groupId) {
        // Encrypted reply video - use GROUP_VIDEO_PRIVATE structure
        const videoParentEntity = GROUP_VIDEO_PRIVATE;
        const videoChildEntity = groupId.toString();
        videoIdentifier = await identifierOperations.buildIdentifier(
          videoChildEntity,
          videoParentEntity,
          false,
          videoParentEntity
        );
        metadataIdentifier = videoIdentifier;
      } else {
        // Public reply video - use QTUBE_VIDEO_BASE
        videoIdentifier = `${QTUBE_VIDEO_BASE}${sanitizeTitle.slice(0, 30)}_${id}`;
        metadataIdentifier = `${videoIdentifier}_metadata`;
      }

      // Generate a short unique code for the video (5 characters)
      const videoCode = shortuid.rnd();

      // Generate comments identifier for the video (not for encrypted videos)
      const commentsId = groupId ? '' : `${QTUBE_VIDEO_BASE}_cm_${id}`;

      // Create video metadata document
      // videoImage and extracts are already compressed and provided by the dialog
      const videoMetadataDoc: VideoMetadataDocument = {
        title: attachment.videoMetadata.title,
        version: 1,
        htmlDescription: attachment.videoMetadata.description || '',
        fullDescription: stripHtmlTags(
          attachment.videoMetadata.description || ''
        ),
        videoReference: {
          name: userName,
          identifier: videoIdentifier,
          service: 'VIDEO',
        },
        commentsId,
        code: videoCode,
        videoType: playableVideoMimeType(
          attachment.file.type,
          attachment.file.name
        ),
        filename: attachment.file.name,
        fileSize: attachment.file.size,
        duration: attachment.videoMetadata.duration || 0,
        category: attachment.videoMetadata.category,
        ...(attachment.videoMetadata.videoImage && {
          videoImage: attachment.videoMetadata.videoImage,
        }),
        ...(attachment.videoMetadata.extracts &&
          attachment.videoMetadata.extracts.length > 0 && {
            extracts: attachment.videoMetadata.extracts,
          }),
        ...(attachment.videoMetadata.subcategory && {
          subcategory: attachment.videoMetadata.subcategory,
        }),
      };

      // Create metadata description with category info
      const subcategoryStr = attachment.videoMetadata.subcategory || '';
      const fullDescriptionText = stripHtmlTags(
        attachment.videoMetadata.description || ''
      );
      const metadescription =
        `**category:${attachment.videoMetadata.category};subcategory:${subcategoryStr};code:${videoCode}**` +
        fullDescriptionText.slice(0, 150);

      // Convert metadata to base64
      const metadataBase64 = await objectToBase64(videoMetadataDoc);

      // Add video file resource to publish queue (with additional metadata)
      resources.push({
        identifier: videoIdentifier,
        service: 'VIDEO',
        file: videoPublishFile(attachment.file),
        name: userName,
        title: attachment.videoMetadata.title.slice(0, 50),
        description: metadescription,
        tag1: QTUBE_VIDEO_BASE,
        filename: attachment.file.name,
      });

      // Add metadata document resource to publish queue
      resources.push({
        identifier: metadataIdentifier,
        service: 'DOCUMENT',
        base64: metadataBase64,
        name: userName,
        title: attachment.videoMetadata.title.slice(0, 50),
        description: metadescription,
        tag1: QTUBE_VIDEO_BASE,
        filename: 'video_metadata.json',
        code: videoCode,
      });

      // Store reference to the metadata document in the reply
      videos.push({
        identifier: metadataIdentifier,
        service: 'DOCUMENT',
        name: userName,
        source: 'upload',
        ...uploadedVideoDisplay(attachment),
      });
    }

    const publishedText = applyQuitterCompatText({
      text,
      name: userName,
      identifier: replyIdentifier,
      poll,
      imageCount: images.length,
      gifCount: gifs.length,
      attachmentCount: attachments.length,
      sourceUrls: publishedEmbedSourceUrls(media, attachments),
    });
    const publishedRichText = resolveCompatPublishedRichText(richText, {
      postName: userName,
      postIdentifier: replyIdentifier,
      hasPoll: Boolean(poll),
      hasEmbeddedVideo: videos.length > 0,
      hasEmbeddedGif: gifs.length > 0,
      hasEmbeddedAttachment: attachments.length > 0,
      imageCount: images.length,
      plainLinks,
    });
    // The continuation keeps its own HTML so it can render under the card.
    const publishedRichTextAfter = resolveCompatPublishedRichText(
      richTextAfter,
      {
        postName: userName,
        postIdentifier: replyIdentifier,
        hasPoll: Boolean(poll),
        hasEmbeddedVideo: videos.length > 0,
        hasEmbeddedGif: gifs.length > 0,
        hasEmbeddedAttachment: attachments.length > 0,
        imageCount: images.length,
        plainLinks,
      }
    );
    const keptPlainLinks = publishedPlainLinks(plainLinks, publishedText);

    // Create reply metadata (same structure as Post but with location)
    // For encrypted replies, we need to handle encryption similar to encrypted posts
    let reply: Post;
    let resourcesTypes: string[] | undefined;

    if (groupId) {
      // For encrypted replies, prepare resource types array
      resourcesTypes = [];
      if (images.length > 0) {
        images.forEach(() => resourcesTypes!.push('image'));
      }
      if (videos.length > 0) {
        videos.forEach(() => resourcesTypes!.push('video'));
      }
      if (gifs.length > 0) {
        gifs.forEach(() => resourcesTypes!.push('gif'));
      }
      resourcesTypes.push(...attachmentResourceTypes(attachments));

      // Prepare content to encrypt (text, images, videos)
      const contentToEncrypt: any = {
        text: publishedText,
        timestamp: Date.now(),
        name: userName,
      };

      if (images.length > 0) {
        contentToEncrypt.images = images;
      }

      if (videos.length > 0) {
        contentToEncrypt.videos = videos;
      }

      if (gifs.length > 0) {
        contentToEncrypt.gifs = gifs;
      }

      if (attachments.length > 0) {
        contentToEncrypt.attachments = attachments;
      }

      if (poll) {
        contentToEncrypt.poll = poll;
      }

      if (publishedRichText) {
        contentToEncrypt.richText = publishedRichText;
      }
      if (publishedRichTextAfter) {
        contentToEncrypt.richTextAfter = publishedRichTextAfter;
      }

      if (keptPlainLinks) {
        contentToEncrypt.plainLinks = keptPlainLinks;
      }

      if (layout?.length) {
        contentToEncrypt.layout = layout;
      }

      // Add location reference for encrypted replies
      contentToEncrypt.location = {
        name: replyToPostName,
        identifier: replyToPostIdentifier,
        service: 'DOCUMENT',
      };

      // Convert to base64 for encryption
      const contentBase64 = await objectToBase64(contentToEncrypt);

      // Encrypt the content using the group's encryption keys
      const encryptedContent = await encryptForGroup(groupId, contentBase64);
      reply = {
        text: '', // Empty text for encrypted replies
        timestamp: Date.now(),
        name: userName,
        groupId,
        resourcesTypes,
        encryptedContent,
        location: {
          name: replyToPostName,
          identifier: replyToPostIdentifier,
          service: 'DOCUMENT',
        },
      };
    } else {
      // Public reply
      reply = {
        text: publishedText,
        timestamp: Date.now(),
        name: userName,
        ...(images.length > 0 && { images }),
        ...(videos.length > 0 && { videos }),
        ...(gifs.length > 0 && { gifs }),
        ...(attachments.length > 0 && { attachments }),
        ...(poll && { poll }),
        ...(publishedRichText && { richText: publishedRichText }),
        ...(publishedRichTextAfter && {
          richTextAfter: publishedRichTextAfter,
        }),
        ...(keptPlainLinks && { plainLinks: keptPlainLinks }),
        ...(layout?.length ? { layout } : {}),
        ...(extraData || {}),
        // Add location reference to the original post being replied to
        location: {
          name: replyToPostName,
          identifier: replyToPostIdentifier,
          service: 'DOCUMENT',
        },
      };
    }

    // Extract hashtags from reply text. Packed after the marks so they fit.
    // A group reply's description is public, so it keeps only the reply mark.
    const hashtagMatches = groupId ? [] : (text.match(/#\w+/g) ?? []);

    // Who it concerns: the first person it mentions (only that one, so
    // hashtags still fit), and whoever owns the Q-App and website it opens.
    const markers = groupId ? [] : await mentionMarkers(text, {
      author: userName,
      hash: (value) =>
        identifierOperations.hashString(value, EnumCollisionStrength.HIGH),
      // A SuperLike's message: the SuperLike tells the post's author.
      // Otherwise the reply mark below does.
      ...(extraData?.superLike
        ? { superLikeOn: replyToPostName }
        : notifyParent
          ? { replyTo: replyToPostName }
          : {}),
    });

    // Add reply indicator with hashed name of the person being replied to
    let replyString = '';
    const hashedReplyToName = notifyParent
      ? await identifierOperations.hashString(
          replyToPostName,
          EnumCollisionStrength.HIGH
        )
      : null;

    if (hashedReplyToName) {
      replyString = `~rply${hashedReplyToName}~`;
    }

    const keywordString = packHashtagKeywords(hashtagMatches, [
      ...markers,
      replyString,
    ]);

    // Convert reply metadata to base64
    const replyBase64 = await objectToBase64(reply);
    assertQuitterPostSize(replyBase64);

    // Add reply metadata resource
    const replyResource: any = {
      identifier: replyIdentifier,
      service: 'DOCUMENT',
      base64: replyBase64,
      name: userName,
    };

    // Build description with hashtags, @ mention, and reply indicator
    const descriptionParts: string[] = [];
    if (keywordString) {
      descriptionParts.push(keywordString);
    }
    descriptionParts.push(...markers);
    if (replyString) {
      descriptionParts.push(replyString);
    }

    // Then the start of the text, so word search finds the reply. A group
    // reply's description stays bare: anyone can read it.
    const description = groupId
      ? descriptionParts.join(',')
      : withSearchText(descriptionParts.join(','), text);
    if (description) {
      replyResource.description = description;
    }

    resources.push(replyResource);
    if (groupId) hideGroupResourceNames(resources, replyIdentifier);
    resources.push(...alsoPublish);

    // Publish all resources (videos + reply metadata) in a single transaction
    await publishMultipleResources(resources);

    // Update local publish state
    // Note: You might want to use a different list name for replies
    addNewResources(`replies-${replyToPostIdentifier}`, [
      {
        qortalMetadata: {
          name: userName,
          service: 'DOCUMENT',
          identifier: replyIdentifier,
        },
        data: reply,
      },
    ]);

    return replyIdentifier;
  } catch (error) {
    console.error('Error publishing reply:', error);
    throw error;
  }
}

/**
 * Publish a repost (retweet) of an existing post to the Qortal blockchain
 *
 * This function creates a repost that uses the same identifier as the original:
 * 1. Uses the original post's identifier (not creating a new one)
 * 2. Publishes under the current user's name
 * 3. Stores metadata about the original post
 * 4. Does not duplicate media - just references the original post
 *
 * @param params - Publishing parameters including user info and original post
 * @returns The identifier of the published repost (same as original)
 */
export async function publishRepost({
  identifierOperations,
  addNewResources,
  userName,
  originalPost,
}: PublishRepostParams): Promise<string> {
  try {
    if (!userName) {
      throw new Error('A Qortal name is required to publish');
    }

    if (!originalPost) {
      throw new Error('Original post is required for reposting');
    }

    // If reposting a repost, get the true original post reference
    // Otherwise use the post being reposted as the original
    const isRepostingARepost = !!originalPost.data.repostMetadata;
    const trueOriginalReference = isRepostingARepost
      ? originalPost.data.repostMetadata!
      : {
          originalPostName: originalPost.qortalMetadata.name,
          originalPostIdentifier: originalPost.qortalMetadata.identifier,
          originalPostService: originalPost.qortalMetadata.service,
        };

    // Check if user is trying to repost their own content (check true original author)
    if (trueOriginalReference.originalPostName === userName) {
      throw new FriendlyError("You can't repost your own post.");
    }

    // Build the repost identifier using the original post identifier
    const repostIdentifier = await identifierOperations.buildIdentifier(
      ENTITY_REPOST,
      trueOriginalReference.originalPostIdentifier,
      true
    );

    // Create repost metadata that references the TRUE original post
    const repost: Post = {
      text: originalPost.data.text,
      timestamp: Date.now(),
      name: userName,
      // Reference the original post's images directly
      ...(originalPost.data.images && {
        images: originalPost.data.images,
      }),
      // Include videos if present
      ...(originalPost.data.videos && {
        videos: originalPost.data.videos,
      }),
      // Add metadata to identify this as a repost pointing to the TRUE original
      repostMetadata: trueOriginalReference,
    };

    // Extract hashtags from original post text (if available)
    const postText = originalPost.data.text || '';
    const keywordString = packHashtagKeywords(postText.match(/#\w+/g) ?? []);

    // Convert repost metadata to base64
    const repostBase64 = await objectToBase64(repost);

    // Publish the repost metadata using the original post's identifier
    // This will be published under the current user's name
    const publishParams: any = {
      action: 'PUBLISH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name: userName,
      identifier: repostIdentifier,
      data64: repostBase64,
    };

    // Only add description if we have keywords
    if (keywordString) {
      publishParams.description = keywordString;
    }

    await qortalRequest(publishParams);

    // Update local publish state
    addNewResources(LIST_POSTS_FEED, [
      {
        qortalMetadata: {
          name: userName,
          service: 'DOCUMENT',
          identifier: repostIdentifier,
          created: Date.now(),
        },
        data: repost,
      },
    ]);

    return repostIdentifier;
  } catch (error) {
    console.error('Error publishing repost:', error);
    throw error;
  }
}

/**
 * Fetch a post from the Qortal blockchain
 */
export function decodeFetchedPost(response: unknown): Post | null {
  if (!response) return null;
  if (typeof response === 'object' && response !== null && 'text' in response) {
    return response as Post;
  }
  if (typeof response !== 'string') return null;

  const raw = response.trim();
  if (!raw) return null;

  try {
    return base64ToObject<Post>(raw);
  } catch {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && 'text' in parsed) {
        return parsed as Post;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function fetchedPostToPostData(
  name: string,
  identifier: string,
  data: Post
): PostData {
  return {
    data,
    qortalMetadata: {
      name,
      identifier,
      service: 'DOCUMENT',
      created: data.timestamp || Date.now(),
    } as QortalMetadata,
  };
}

export async function fetchPost(
  userName: string,
  identifier: string
): Promise<Post | null> {
  try {
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name: userName,
      identifier: identifier,
    });

    return decodeFetchedPost(response);
  } catch (error) {
    console.error('Error fetching post:', error);
    return null;
  }
}

type OwnedResource = { name: string; service: string; identifier: string };

/**
 * A video uploaded with its post goes out in the same publish, before the
 * post. A post that only links to an older video must not delete it.
 */
const VIDEO_WITH_POST_MS = 15 * 60_000;

/** Core's listing of one resource, or null. Dates a video from before the upload marker. */
async function findPublishedResource(
  ref: OwnedResource
): Promise<{ created?: number } | null> {
  try {
    const params = new URLSearchParams({
      service: ref.service,
      name: ref.name,
      exactmatchnames: 'true',
      identifier: ref.identifier,
      mode: 'LATEST',
      limit: '5',
    });
    const response = await fetch(`/arbitrary/resources/search?${params}`);
    if (!response.ok) return null;
    const rows = (await response.json()) as Array<{
      identifier?: string;
      created?: number;
      size?: number;
    }>;
    return (
      rows.find(
        (row) => row.identifier === ref.identifier && row.size !== 32
      ) || null
    );
  } catch {
    return null;
  }
}

/** A public video's post reference is its Q-Tube `_metadata` document. */
function videoFileIdentifier(video: PostVideo): string {
  return video.identifier.endsWith('_metadata')
    ? video.identifier.slice(0, -'_metadata'.length)
    : video.identifier;
}

/**
 * Everything a post published alongside itself: uploaded videos with their
 * Q-Tube metadata, and uploaded files with their thumbnails and Q-Share page.
 * A video or file the post only links to stays, and so does anything
 * published under another name.
 */
export async function postAuxiliaryResources(
  content: { videos?: PostVideo[]; attachments?: PostAttachment[] },
  author: string,
  postTimes: number[],
  lookup: (
    ref: OwnedResource
  ) => Promise<{ created?: number } | null> = findPublishedResource
): Promise<OwnedResource[]> {
  const found = new Map<string, OwnedResource>();
  const add = (service: string, identifier: string) => {
    found.set(`${service}\n${identifier}`, {
      name: author,
      service,
      identifier,
    });
  };

  for (const video of content.videos || []) {
    if (!video?.identifier || video.name !== author) continue;
    // A Rev post's video is the Rev's: only the post's stub goes.
    if (video.source === 'rev') {
      if (isRevPostVideoIdentifier(video.identifier)) {
        add('DOCUMENT', video.identifier);
      }
      continue;
    }
    const fileId = videoFileIdentifier(video);
    let uploaded = video.source === 'upload';
    if (!uploaded) {
      const published = await lookup({
        name: author,
        service: 'VIDEO',
        identifier: fileId,
      });
      const created = published?.created || 0;
      uploaded =
        created > 0 &&
        postTimes.some(
          (time) =>
            time > 0 &&
            created <= time + 60_000 &&
            time - created <= VIDEO_WITH_POST_MS
        );
    }
    if (!uploaded) continue;
    add('DOCUMENT', video.identifier);
    add('VIDEO', fileId);
  }

  for (const attachment of content.attachments || []) {
    if (
      attachment?.source !== 'upload' ||
      attachment.name !== author ||
      !attachment.identifier
    ) {
      continue;
    }
    add(attachment.service || 'FILE', attachment.identifier);
    const thumbnail = attachment.thumbnail;
    if (thumbnail?.identifier && thumbnail.name === author) {
      add(thumbnail.service || 'IMAGE', thumbnail.identifier);
    }
    if (
      attachment.shareIdentifier &&
      (attachment.shareName || author) === author
    ) {
      add('DOCUMENT', attachment.shareIdentifier);
    }
  }

  return [...found.values()];
}

/**
 * Delete a post together with the videos and files uploaded with it, in one
 * publish. Images are stored inside the post, so they go with it.
 *
 * @param postMetadata - The QortalMetadata of the post to delete
 * @param post - The post data containing media identifiers
 * @param deleteResourceFn - The deleteResource function from useResources hook
 * @param alsoDelete - Deleted in the same publish, such as the post's pin
 * @returns Whether videos or files were left on QDN: an encrypted post that
 * can't be opened any more hides which ones it published
 */
export async function deletePost(
  postMetadata: QortalMetadata,
  post: Post,
  deleteResourceFn: (resourcesToDelete: QortalMetadata[]) => Promise<boolean>,
  lookup?: (ref: OwnedResource) => Promise<{ created?: number } | null>,
  alsoDelete: QortalMetadata[] = []
): Promise<{ mediaKept: boolean }> {
  try {
    const author = postMetadata.name;
    let mediaKept = false;
    const postTimes = [postMetadata.created || 0, postMetadata.updated || 0];
    const contents: Array<{
      videos?: PostVideo[];
      attachments?: PostAttachment[];
    }> = [post];

    // An encrypted group post keeps its media references in the ciphertext.
    if (post.groupId && post.encryptedContent) {
      try {
        const decrypted = await qortalRequest({
          action: 'DECRYPT_QORTAL_GROUP_DATA',
          groupId: post.groupId,
          base64: post.encryptedContent,
        });
        const jsonString = decodeURIComponent(escape(atob(decrypted)));
        contents.push(JSON.parse(jsonString));
      } catch (error) {
        // No access to the group any more: delete the post alone.
        console.error('Failed to decrypt post for media deletion:', error);
        // Images live inside the post and GIFs aren't the poster's, so any
        // other kind it lists was published with it and stays.
        mediaKept = (post.resourcesTypes || []).some(
          (type) => type !== 'image' && type !== 'gif'
        );
      }
    }

    const resourcesToDelete: QortalMetadata[] = [postMetadata];
    const seen = new Set([
      `${postMetadata.service}\n${postMetadata.identifier}`,
    ]);
    for (const content of contents) {
      const extras = await postAuxiliaryResources(
        content,
        author,
        postTimes,
        lookup
      );
      for (const ref of extras) {
        const key = `${ref.service}\n${ref.identifier}`;
        if (seen.has(key)) continue;
        seen.add(key);
        resourcesToDelete.push({
          ...ref,
          created: 0,
          size: 0,
        } as unknown as QortalMetadata);
      }
    }
    for (const extra of alsoDelete) {
      const key = `${extra.service}\n${extra.identifier}`;
      if (seen.has(key)) continue;
      seen.add(key);
      resourcesToDelete.push(extra);
    }

    await deleteResourceFn(resourcesToDelete);
    for (const resource of resourcesToDelete.slice(1)) {
      invalidateQdnResource(resource);
    }
    return { mediaKept };
  } catch (error) {
    console.error('Error deleting post:', error);
    throw error;
  }
}

/**
 * Update an existing post's text content and images
 *
 * This updates the post text and/or images.
 * Images are stored as base64 inside the post (max 10 images).
 *
 * @param userName - The name of the user who owns the post
 * @param identifier - The identifier of the post to update
 * @param newText - The new text content for the post
 * @param newMedia - The new media attachments (optional)
 * @param identifierOperations - Operations for identifier management
 * @param updatePublish - Function to update local state
 * @param post - The existing post data
 * @returns The published QDN body, plus the plaintext to show on the card
 */
export async function updatePost(
  userName: string,
  identifier: string,
  newText: string,
  _identifierOperations: any,
  updateNewResources: any,
  post: PostData,
  publishMultipleResources: (resources: any[]) => Promise<any>,
  newMedia?: MediaAttachment[],
  decryptedContent?: {
    text: string;
    images?: any[];
    videos?: any[];
    gifs?: PostLibraryGif[];
    attachments?: PostAttachment[];
    poll?: PostPoll;
    richText?: string;
    richTextAfter?: string;
    plainLinks?: string[];
    layout?: string[];
  },
  poll?: PostPoll | null,
  richText?: string,
  plainLinks?: string[],
  richTextAfter?: string,
  layout?: string[]
): Promise<{ published: Post; display: Post }> {
  try {
    if (!userName) {
      throw new Error('A Qortal name is required to update a post');
    }

    if (!identifier) {
      throw new Error('Post not found');
    }

    const resources: any[] = [];
    let images: PostImage[] | undefined = post.data.images;
    let videos: PostVideo[] | undefined = post.data.videos;
    const videoTempResources: any[] = [];

    // Check for removed videos in encrypted posts (even if no new media is added)
    // For encrypted posts, get the original videos from decryptedContent
    // This needs to happen before processing new media
    if (post.data.groupId) {
      const originalVideos = decryptedContent?.videos || [];

      if (originalVideos.length > 0) {
        // Determine which videos are being kept
        let keptVideoIdentifiers = new Set<string>();

        if (newMedia && newMedia.length > 0) {
          // If new media is provided, check which existing videos are in it
          const videoMedia = newMedia.filter((m) => m.type === 'video');
          const existingVideos = videoMedia
            .filter((m) => m.existingVideo)
            .map((m) => m.existingVideo!);
          keptVideoIdentifiers = new Set(
            existingVideos.map((v) => v.identifier)
          );
        }
        // If newMedia is undefined or empty, that means ALL videos are being removed

        // Find videos that were in the original post but not being kept
        const removedVideos = originalVideos.filter(
          (video: any) => !keptVideoIdentifiers.has(video.identifier)
        );

        // Add removed video resources (both metadata and video file) to deletion list
        for (const removedVideo of removedVideos) {
          // Add the metadata document deletion to resources array
          resources.push({
            name: removedVideo.name,
            service: 'DOCUMENT',
            identifier: removedVideo.identifier,
            data64: 'RA==', // Special value to mark resource for deletion
          });

          // For encrypted videos, the video identifier is the same as metadata identifier
          // (no _metadata suffix). Add the video file deletion.
          resources.push({
            name: removedVideo.name,
            service: 'VIDEO',
            identifier: removedVideo.identifier, // Same identifier for encrypted videos
            data64: 'RA==', // Special value to mark resource for deletion
          });
        }
      }
    }

    // A media list, including an empty one, replaces the post's media.
    // An empty list means the author removed every picture, file, and video.
    if (newMedia) {
      const imageMedia = newMedia.filter((m) => m.type === 'image');
      const videoMedia = newMedia.filter((m) => m.type === 'video');

      if (imageMedia.length > MAX_POST_IMAGES) {
        throw new FriendlyError(
          `Maximum ${MAX_POST_IMAGES} images allowed per post`
        );
      }

      // Enforce max 1 video total (existing + new)
      if (videoMedia.length > 1) {
        throw new FriendlyError('Maximum 1 video allowed per post');
      }

      // Compress and convert images to base64
      if (imageMedia.length > 0) {
        images = await compressPostImages(
          imageMedia.map((attachment) => attachment.file),
          postImageBudget(
            post.data.groupId,
            poll === undefined ? decryptedContent?.poll || post.data.poll : poll
          )
        );
      } else {
        images = undefined;
      }

      // Handle videos: separate existing videos from new uploads
      const existingVideos = videoMedia
        .filter((m) => m.existingVideo)
        .map((m) => m.existingVideo!);
      const newVideoUploads = videoMedia.filter((m) => !m.existingVideo);

      // Start with existing videos
      videos = existingVideos.length > 0 ? [...existingVideos] : [];

      // Process new video uploads - same as publishPost
      for (let i = 0; i < newVideoUploads.length; i++) {
        const attachment = newVideoUploads[i];

        if (!attachment.videoMetadata) {
          throw new Error('Video metadata is required');
        }

        // Sanitize the video title for use in identifier
        const sanitizeTitle = attachment.videoMetadata.title
          .replace(/[^a-zA-Z0-9\s-]/g, '')
          .replace(/\s+/g, '-')
          .replace(/-+/g, '-')
          .trim()
          .toLowerCase();

        // Generate a unique ID for this video
        const id = uid.rnd();

        // Check if this is a private group post
        const isGroupPost = !!post.data.groupId;

        // Create identifier for the video file
        // For private group videos, use GROUP_VIDEO_PRIVATE structure
        // For public videos, use QTUBE_VIDEO_BASE
        let videoIdentifier: string;
        let metadataIdentifier: string;

        if (isGroupPost) {
          // Private group video - use GROUP_VIDEO_PRIVATE structure
          const videoParentEntity = GROUP_VIDEO_PRIVATE;
          const videoChildEntity = post.data.groupId!.toString();
          videoIdentifier = await _identifierOperations.buildIdentifier(
            videoChildEntity,
            videoParentEntity,
            false,
            videoParentEntity
          );
          metadataIdentifier = await _identifierOperations.buildIdentifier(
            videoChildEntity,
            videoParentEntity,
            false,
            videoParentEntity
          );
        } else {
          // Public video - use QTUBE_VIDEO_BASE
          videoIdentifier = `${QTUBE_VIDEO_BASE}${sanitizeTitle.slice(0, 30)}_${id}`;
          metadataIdentifier = `${videoIdentifier}_metadata`;
        }

        // Generate a short unique code for the video (5 characters)
        const videoCode = shortuid.rnd();

        // Generate comments identifier for the video
        const commentsId = isGroupPost ? '' : `${QTUBE_VIDEO_BASE}_cm_${id}`;

        // Create video metadata document
        const videoMetadataDoc: VideoMetadataDocument = {
          title: attachment.videoMetadata.title,
          version: 1,
          htmlDescription: attachment.videoMetadata.description || '',
          fullDescription: stripHtmlTags(
            attachment.videoMetadata.description || ''
          ),
          videoReference: {
            name: userName,
            identifier: videoIdentifier,
            service: 'VIDEO',
          },
          commentsId,
          code: videoCode,
          videoType: playableVideoMimeType(
            attachment.file.type,
            attachment.file.name
          ),
          filename: attachment.file.name,
          fileSize: attachment.file.size,
          duration: attachment.videoMetadata.duration || 0,
          category: attachment.videoMetadata.category,
          ...(attachment.videoMetadata.videoImage && {
            videoImage: attachment.videoMetadata.videoImage,
          }),
          ...(attachment.videoMetadata.extracts &&
            attachment.videoMetadata.extracts.length > 0 && {
              extracts: attachment.videoMetadata.extracts,
            }),
          ...(attachment.videoMetadata.subcategory && {
            subcategory: attachment.videoMetadata.subcategory,
          }),
        };

        // Create metadata description with category info
        const subcategoryStr = attachment.videoMetadata.subcategory || '';
        const fullDescriptionText = stripHtmlTags(
          attachment.videoMetadata.description || ''
        );
        const metadescription =
          `**category:${attachment.videoMetadata.category};subcategory:${subcategoryStr};code:${videoCode}**` +
          fullDescriptionText.slice(0, 150);

        // Convert metadata to base64
        let metadataBase64 = await objectToBase64(videoMetadataDoc);

        // Generate encryption parameters for private group videos
        let encryptionKey: string | undefined;
        let encryptionIv: string | undefined;
        if (isGroupPost) {
          const { key, iv } = createEncryptionParams();
          encryptionKey = bytesToBase64(key);
          encryptionIv = bytesToBase64(iv);

          // Encrypt the video metadata for private groups
          metadataBase64 = await encryptForGroup(
            post.data.groupId!,
            metadataBase64
          );
        }

        // Add video file resource to publish queue
        // Only add tag1 for public videos (not private group videos)
        const videoResource: any = {
          identifier: videoIdentifier,
          service: 'VIDEO',
          file: videoPublishFile(attachment.file),
          name: userName,
          title: attachment.videoMetadata.title.slice(0, 50),
          description: metadescription,
          filename: attachment.file.name,
        };
        if (!isGroupPost) {
          videoResource.tag1 = QTUBE_VIDEO_BASE;
        } else {
          // Add encryption parameters for private group videos
          videoResource.encryption = {
            encryptionType: 'streamed-v1',
            iv: encryptionIv,
            key: encryptionKey,
          };
        }
        resources.push(videoResource);

        // Add metadata document resource to publish queue
        // Only add tag1 and code for public videos
        const metadataResource: any = {
          identifier: metadataIdentifier,
          service: 'DOCUMENT',
          base64: metadataBase64,
          name: userName,
          title: attachment.videoMetadata.title.slice(0, 50),
          description: metadescription,
          filename: 'video_metadata.json',
        };
        if (!isGroupPost) {
          metadataResource.tag1 = QTUBE_VIDEO_BASE;
          metadataResource.code = videoCode;
        }
        resources.push(metadataResource);

        videoTempResources.push({
          qortalMetadata: {
            name: userName,
            service: 'DOCUMENT',
            identifier: metadataIdentifier,
            created: Date.now(),
          },
          data: isGroupPost ? metadataBase64 : videoMetadataDoc,
        });

        // Store reference to the metadata document in the post
        // For private group posts, add encryption key and IV (use the same ones generated above)
        if (post.data.groupId) {
          videos.push({
            identifier: metadataIdentifier,
            service: 'DOCUMENT',
            name: userName,
            key: encryptionKey,
            iv: encryptionIv,
            mimeType: playableVideoMimeType(
              attachment.file.type,
              attachment.file.name
            ),
            source: 'upload',
          });
        } else {
          videos.push({
            identifier: metadataIdentifier,
            service: 'DOCUMENT',
            name: userName,
            mimeType: playableVideoMimeType(
              attachment.file.type,
              attachment.file.name
            ),
            source: 'upload',
            ...uploadedVideoDisplay(attachment),
          });
        }
      }

      // Clear videos array if empty
      if (videos.length === 0) {
        videos = undefined;
      }
    } else {
      // If no new media is provided, we need to check if videos should be cleared
      // This handles the case where user removes all media without adding anything
      if (
        post.data.groupId &&
        decryptedContent?.videos &&
        decryptedContent.videos.length > 0
      ) {
        // All videos were removed (deletion resources already added above)
        videos = undefined;
      }
    }

    const nextPoll =
      poll === undefined ? decryptedContent?.poll || post.data.poll : poll;
    const resolvedGifs = newMedia
      ? collectLibraryGifsFromMedia(newMedia)
      : decryptedContent?.gifs || post.data.gifs || [];
    if (newMedia && resolvedGifs.length > MAX_POST_GIFS) {
      throw new FriendlyError(`Maximum ${MAX_POST_GIFS} GIFs allowed per post`);
    }
    const resolvedAttachments = newMedia
      ? await preparePublishedAttachments(
          newMedia,
          userName,
          resources,
          post.data.groupId,
          {
            postText: newText,
            postLink: buildTorqPostLink(userName, identifier),
          }
        )
      : decryptedContent?.attachments || post.data.attachments || [];
    // A Rev post keeps its Revs: their videos and links never reach the
    // composer, so they go back in here.
    const editedRevs = post.data.groupId ? [] : readRevPostItems(post.data);
    const postRevs = await readPostRevs(editedRevs);
    if (editedRevs.length) {
      const kept = new Set((videos || []).map((video) => video.identifier));
      const revVideos = (post.data.videos || []).filter(
        (video) => video.source === 'rev' && !kept.has(video.identifier)
      );
      videos = [...(videos || []), ...revVideos];
    }
    const removedEmbeds = {
      originalAttachments:
        decryptedContent?.attachments || post.data.attachments,
      keptAttachments: resolvedAttachments,
      originalGifs: decryptedContent?.gifs || post.data.gifs,
      keptGifs: resolvedGifs,
      originalVideos: decryptedContent?.videos || post.data.videos,
      keptVideos: videos,
    };
    const publishedText = applyQuitterCompatText({
      text: stripRemovedPostEmbeds(newText, removedEmbeds),
      name: userName,
      identifier,
      poll: nextPoll,
      imageCount: images?.length ?? 0,
      gifCount: resolvedGifs.length,
      attachmentCount: resolvedAttachments.length,
      sourceUrls: [
        ...publishedEmbedSourceUrls(newMedia, resolvedAttachments),
        ...revPostLinks(editedRevs, postRevs.covered),
      ],
    });
    const publishedRichText = resolveCompatPublishedRichText(
      richText ? stripRemovedPostEmbeds(richText, removedEmbeds) : richText,
      {
        postName: userName,
        postIdentifier: identifier,
        hasPoll: Boolean(nextPoll),
        hasEmbeddedVideo: Boolean(videos?.length),
        hasEmbeddedGif: resolvedGifs.length > 0,
        hasEmbeddedAttachment: resolvedAttachments.length > 0,
        imageCount: images?.length ?? 0,
        plainLinks,
      }
    );
    // The continuation keeps its own HTML so it can render under the card.
    const publishedRichTextAfter = resolveCompatPublishedRichText(
      richTextAfter
        ? stripRemovedPostEmbeds(richTextAfter, removedEmbeds)
        : richTextAfter,
      {
        postName: userName,
        postIdentifier: identifier,
        hasPoll: Boolean(nextPoll),
        hasEmbeddedVideo: Boolean(videos?.length),
        hasEmbeddedGif: resolvedGifs.length > 0,
        hasEmbeddedAttachment: resolvedAttachments.length > 0,
        imageCount: images?.length ?? 0,
        plainLinks,
      }
    );
    const keptPlainLinks = publishedPlainLinks(
      plainLinks ?? decryptedContent?.plainLinks ?? post.data.plainLinks,
      publishedText
    );

    // Create updated post with new text, images, and videos
    let updatedPost: Post;

    // Handle encrypted posts (with groupId)
    if (post.data.groupId) {
      // For encrypted posts, we need to encrypt the content
      const contentToEncrypt: any = {
        text: publishedText,
      };

      // Add images if they exist
      if (images && images.length > 0) {
        contentToEncrypt.images = images;
      }

      // Add videos if they exist
      if (videos && videos.length > 0) {
        contentToEncrypt.videos = videos;
      }

      if (nextPoll) {
        contentToEncrypt.poll = nextPoll;
      }

      if (resolvedGifs.length > 0) {
        contentToEncrypt.gifs = resolvedGifs;
      }

      if (resolvedAttachments.length > 0) {
        contentToEncrypt.attachments = resolvedAttachments;
      }

      if (publishedRichText) {
        contentToEncrypt.richText = publishedRichText;
      }
      if (publishedRichTextAfter) {
        contentToEncrypt.richTextAfter = publishedRichTextAfter;
      }

      if (keptPlainLinks) {
        contentToEncrypt.plainLinks = keptPlainLinks;
      }

      if (layout?.length) {
        contentToEncrypt.layout = layout;
      }

      // Convert to base64 for encryption
      const contentBase64 = await objectToBase64(contentToEncrypt);

      // Encrypt the content using the group's encryption keys
      const encryptedContent = await encryptForGroup(
        post.data.groupId,
        contentBase64
      );

      // Build resourcesTypes array
      const resourcesTypes: string[] = [];
      if (images && images.length > 0) {
        images.forEach(() => resourcesTypes.push('image'));
      }
      if (videos && videos.length > 0) {
        videos.forEach(() => resourcesTypes.push('video'));
      }
      resolvedGifs.forEach(() => resourcesTypes.push('gif'));
      resourcesTypes.push(...attachmentResourceTypes(resolvedAttachments));

      // Create encrypted post structure
      updatedPost = {
        text: '', // Empty text for encrypted posts
        timestamp: Date.now(),
        name: userName,
        groupId: post.data.groupId,
        resourcesTypes: resourcesTypes.length > 0 ? resourcesTypes : undefined,
        encryptedContent,
      };
    } else {
      // Standard public post update
      updatedPost = {
        ...post.data,
        text: publishedText,
        timestamp: Date.now(), // Update timestamp
        ...(images && images.length > 0 ? { images } : {}),
        ...(videos && videos.length > 0 ? { videos } : {}),
        ...(resolvedGifs.length > 0 ? { gifs: resolvedGifs } : {}),
        ...(resolvedAttachments.length > 0
          ? { attachments: resolvedAttachments }
          : {}),
        ...(nextPoll ? { poll: nextPoll } : {}),
        ...(publishedRichText ? { richText: publishedRichText } : {}),
        ...(publishedRichTextAfter
          ? { richTextAfter: publishedRichTextAfter }
          : {}),
        ...(keptPlainLinks ? { plainLinks: keptPlainLinks } : {}),
        ...(layout?.length ? { layout } : {}),
      };

      // If no images, ensure the images property is removed
      if (!images || images.length === 0) {
        delete updatedPost.images;
      }

      // If no videos, ensure the videos property is removed
      if (!videos || videos.length === 0) {
        delete updatedPost.videos;
      }

      if (resolvedGifs.length === 0) {
        delete updatedPost.gifs;
      }

      if (resolvedAttachments.length === 0) {
        delete updatedPost.attachments;
      }

      if (!nextPoll) {
        delete updatedPost.poll;
      }

      if (!publishedRichText) {
        delete updatedPost.richText;
      }

      if (!publishedRichTextAfter) {
        delete updatedPost.richTextAfter;
      }

      if (!keptPlainLinks) {
        delete updatedPost.plainLinks;
      }

      if (!layout?.length) {
        delete updatedPost.layout;
      }

      const carried = updatedPost as Post & {
        revisions?: unknown;
        images?: Array<{ src: string; id?: string }>;
      };
      delete carried.revisions;
      if (carried.images) {
        carried.images = carried.images.map((image) => ({ src: image.src }));
      }
    }

    // Extract hashtags from new text. Packed after the marks so they fit.
    // An encrypted group post keeps them out of its public description.
    const privateEdit = Boolean(post.data.groupId);
    const hashtagMatches = privateEdit
      ? []
      : [...(newText.match(/#\w+/g) ?? []), ...postRevs.hashtags];

    // An edited SuperLike message stays one, and an edited reply keeps the
    // mark that tells the post's author about it.
    const answered = post.data.location?.name;
    const superLikeOn = (post.data as { superLike?: unknown }).superLike
      ? answered
      : undefined;
    const replyTo = superLikeOn === undefined ? answered : undefined;
    // Who it concerns: the first person it mentions (only that one, so
    // hashtags still fit), and whoever owns the Q-App and website it opens.
    const markers = privateEdit ? [] : await mentionMarkers(newText, {
      author: userName,
      hash: (value) =>
        _identifierOperations.hashString(value, EnumCollisionStrength.HIGH),
      // A SuperLike's message: the SuperLike tells the post's author.
      ...(superLikeOn !== undefined ? { superLikeOn } : {}),
      ...(replyTo ? { replyTo } : {}),
    });
    const hashedReplyTo = replyTo
      ? await _identifierOperations.hashString(
          replyTo,
          EnumCollisionStrength.HIGH
        )
      : null;
    const replyString = hashedReplyTo ? `~rply${hashedReplyTo}~` : '';

    const keywordString = packHashtagKeywords(hashtagMatches, [
      ...markers,
      replyString,
    ]);

    // Convert updated post to base64
    const postBase64 = await objectToBase64(updatedPost);
    assertQuitterPostSize(postBase64);

    // Build description with hashtags, @ mention, and reply indicator
    const descriptionParts: string[] = [];
    if (keywordString) {
      descriptionParts.push(keywordString);
    }
    descriptionParts.push(...markers);
    if (replyString) {
      descriptionParts.push(replyString);
    }

    // Add the updated post to the resources array
    const postResource: any = {
      identifier: identifier,
      service: 'DOCUMENT',
      name: userName,
      data64: postBase64,
    };

    // The edited text replaces the old one in search too.
    const description = privateEdit
      ? descriptionParts.join(',')
      : withSearchText(descriptionParts.join(','), newText);
    if (description) {
      postResource.description = description;
    }

    resources.push(postResource);
    if (post.data.groupId) hideGroupResourceNames(resources, identifier);

    // Publish everything together (deletions, new videos, and updated post)
    await publishMultipleResources(resources);

    // Update local state - include the updated post and any new video metadata
    const resourcesToUpdate = [
      {
        qortalMetadata: { ...post.qortalMetadata, updated: Date.now() },
        data: updatedPost,
      },
      ...videoTempResources, // Add any new video metadata that was uploaded
    ];

    updateNewResources(resourcesToUpdate);
    const displayPost: Post = updatedPost.encryptedContent
      ? {
          text: publishedText,
          timestamp: updatedPost.timestamp,
          name: userName,
          groupId: post.data.groupId,
          ...(post.data.location ? { location: post.data.location } : {}),
          ...(post.data.repostMetadata
            ? { repostMetadata: post.data.repostMetadata }
            : {}),
          ...(images && images.length > 0 ? { images } : {}),
          ...(videos && videos.length > 0 ? { videos } : {}),
          ...(resolvedGifs.length > 0 ? { gifs: resolvedGifs } : {}),
          ...(resolvedAttachments.length > 0
            ? { attachments: resolvedAttachments }
            : {}),
          ...(nextPoll ? { poll: nextPoll } : {}),
          ...(publishedRichText ? { richText: publishedRichText } : {}),
          ...(publishedRichTextAfter
            ? { richTextAfter: publishedRichTextAfter }
            : {}),
          ...(keptPlainLinks ? { plainLinks: keptPlainLinks } : {}),
          ...(layout?.length ? { layout } : {}),
        }
      : updatedPost;
    return { published: updatedPost, display: displayPost };
  } catch (error) {
    console.error('Error updating post:', error);
    throw error;
  }
}

/**
 * Like a post by publishing a simple "liked" resource
 *
 * @param postIdentifier - The identifier of the post to like
 * @param identifierOperations - Operations for identifier management
 * @param userName - The name of the user liking the post
 * @param addNewResources - Function to update local state
 * @returns The identifier of the published like resource
 */
export async function likePost(
  postIdentifier: string,
  identifierOperations: any,
  userName: string,
  addNewResources: any
): Promise<string> {
  try {
    if (!userName) {
      throw new Error('A Qortal name is required to like a post');
    }

    if (!postIdentifier) {
      throw new Error('Post identifier is required');
    }

    // Create a unique identifier for the like by hashing separately and concatenating
    const likeHash = await identifierOperations.hashString(
      'like',
      EnumCollisionStrength.HIGH
    );
    const postHash = await identifierOperations.hashString(
      postIdentifier,
      EnumCollisionStrength.HIGH
    );

    if (!likeHash || !postHash) {
      throw new Error('Failed to create like identifier');
    }

    const likeIdentifier = likeHash + postHash;

    // Create simple like data
    const likeData = 'this post has been liked';

    // Convert to base64
    const likeBase64 = stringToBase64(likeData);
    // Publish the like
    await qortalRequest({
      action: 'PUBLISH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name: userName,
      identifier: likeIdentifier,
      data64: likeBase64,
    });
    addNewResources(`${likeIdentifier}-${userName}`, [
      {
        qortalMetadata: {
          name: userName,
          service: 'DOCUMENT',
          identifier: likeIdentifier,
          size: 100,
          created: Date.now(),
        },
        data: {},
      },
    ]);
    addNewResources(likeIdentifier, [
      {
        qortalMetadata: {
          name: userName,
          service: 'DOCUMENT',
          identifier: likeIdentifier,
          size: 100,
          created: Date.now(),
        },
        data: {},
      },
    ]);
    invalidateQdnResource({
      name: userName,
      service: 'DOCUMENT',
      identifier: likeIdentifier,
    });
    invalidateQdnSearchesForIdentifier(likeIdentifier);
    invalidateLikeSnapshot(postIdentifier);
    return likeIdentifier;
  } catch (error) {
    console.error('Error liking post:', error);
    throw error;
  }
}

/**
 * Unlike a post by deleting the like resource
 *
 * @param postIdentifier - The identifier of the post to unlike
 * @param identifierOperations - Operations for identifier management
 * @param userName - The name of the user unliking the post
 * @param deleteResourceFn - The deleteResource function from lists
 * @returns Promise that resolves when deletion is complete
 */
export async function unlikePost(
  postIdentifier: string,
  identifierOperations: any,
  userName: string,
  deleteResourceFn: (resourcesToDelete: QortalMetadata[]) => Promise<boolean>
): Promise<void> {
  try {
    if (!userName) {
      throw new Error('A Qortal name is required to unlike a post');
    }

    if (!postIdentifier) {
      throw new Error('Post identifier is required');
    }

    // Get the like identifier by hashing separately and concatenating
    const likeHash = await identifierOperations.hashString(
      'like',
      EnumCollisionStrength.HIGH
    );
    const postHash = await identifierOperations.hashString(
      postIdentifier,
      EnumCollisionStrength.HIGH
    );

    if (!likeHash || !postHash) {
      throw new Error('Failed to create like identifier');
    }

    const likeIdentifier = likeHash + postHash;

    // Delete the like resource
    await deleteResourceFn([
      {
        name: userName,
        service: 'DOCUMENT',
        identifier: likeIdentifier,
      } as QortalMetadata,
    ]);
    invalidateQdnResource({
      name: userName,
      service: 'DOCUMENT',
      identifier: likeIdentifier,
    });
    invalidateQdnSearchesForIdentifier(likeIdentifier);
    invalidateLikeSnapshot(postIdentifier);
  } catch (error) {
    console.error('Error unliking post:', error);
    throw error;
  }
}

/**
 * Follow a user by publishing a simple "following" resource
 *
 * @param targetUserName - The name of the user to follow
 * @param identifierOperations - Operations for identifier management
 * @param currentUserName - The name of the user doing the following
 * @param addNewResources - Function to update local state
 * @returns The identifier of the published follow resource
 */
export async function followUser(
  targetUserName: string,
  identifierOperations: any,
  currentUserName: string,
  addNewResources: any
): Promise<string> {
  try {
    if (!currentUserName) {
      throw new Error('A Qortal name is required to follow a user');
    }

    if (!targetUserName) {
      throw new Error('Target user name is required');
    }

    if (targetUserName === currentUserName) {
      throw new FriendlyError("You can't follow yourself.");
    }

    // Create a unique identifier for the follow by hashing separately and concatenating
    const followHash = await identifierOperations.hashString(
      'follow',
      EnumCollisionStrength.HIGH
    );
    const userHash = await identifierOperations.hashString(
      targetUserName,
      EnumCollisionStrength.HIGH
    );

    if (!followHash || !userHash) {
      throw new Error('Failed to create follow identifier');
    }

    const followIdentifier = followHash + userHash;

    // Create follow data with target username for easy retrieval
    const followData = {
      followedName: targetUserName,
    };

    // Convert to base64
    const followBase64 = await objectToBase64(followData);

    // Publish the follow
    await qortalRequest({
      action: 'PUBLISH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name: currentUserName,
      identifier: followIdentifier,
      data64: followBase64,
    });

    addNewResources(`${followIdentifier}-${currentUserName}`, [
      {
        qortalMetadata: {
          name: currentUserName,
          service: 'DOCUMENT',
          identifier: followIdentifier,
          size: 100,
          created: Date.now(),
        },
        data: {
          targetUserName,
          timestamp: Date.now(),
        },
      },
    ]);
    addNewResources(followIdentifier, [
      {
        qortalMetadata: {
          name: currentUserName,
          service: 'DOCUMENT',
          identifier: followIdentifier,
          size: 100,
          created: Date.now(),
        },
        data: {
          targetUserName,
          timestamp: Date.now(),
        },
      },
    ]);

    return followIdentifier;
  } catch (error) {
    console.error('Error following user:', error);
    throw error;
  }
}

/**
 * Unfollow a user by deleting the follow resource
 *
 * @param targetUserName - The name of the user to unfollow
 * @param identifierOperations - Operations for identifier management
 * @param currentUserName - The name of the user doing the unfollowing
 * @param deleteResourceFn - The deleteResource function from lists
 * @returns Promise that resolves when deletion is complete
 */
export async function unfollowUser(
  targetUserName: string,
  identifierOperations: any,
  currentUserName: string,
  deleteResourceFn: (resourcesToDelete: QortalMetadata[]) => Promise<boolean>
): Promise<void> {
  try {
    if (!currentUserName) {
      throw new Error('A Qortal name is required to unfollow a user');
    }

    if (!targetUserName) {
      throw new Error('Target user name is required');
    }

    // Get the follow identifier by hashing separately and concatenating
    const followHash = await identifierOperations.hashString(
      'follow',
      EnumCollisionStrength.HIGH
    );
    const userHash = await identifierOperations.hashString(
      targetUserName,
      EnumCollisionStrength.HIGH
    );

    if (!followHash || !userHash) {
      throw new Error('Failed to create follow identifier');
    }

    const followIdentifier = followHash + userHash;

    // Delete the follow resource
    await deleteResourceFn([
      {
        name: currentUserName,
        service: 'DOCUMENT',
        identifier: followIdentifier,
      } as QortalMetadata,
    ]);
  } catch (error) {
    console.error('Error unfollowing user:', error);
    throw error;
  }
}
