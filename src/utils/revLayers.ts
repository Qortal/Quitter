/**
 * The JSON document behind every Rev, and the checks a fetched one must pass.
 * Revs come from anyone on QDN, so nothing in a document is trusted: unknown
 * layers are dropped, numbers are clamped, and colours and ids must match a
 * known shape before the stage renders them.
 */
import {
  REV_IMAGE_DURATION_MS,
  REV_MAX_IMAGE_DURATION_MS,
  REV_MAX_LAYERS,
  REV_MAX_MENTIONS,
  REV_MAX_PHOTO_LAYERS,
  REV_MAX_TEXT_CHARS,
  REV_MAX_VIDEO_MS,
  REV_MIN_IMAGE_DURATION_MS,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
  REV_VIDEO_GRACE_MS,
} from '../constants/revs';
import { parseTorqPostLink } from './quitterCompat';

export const REV_DOCUMENT_VERSION = 1;

export type RevMediaType = 'image' | 'video';

export interface RevMedia {
  type: RevMediaType;
  service: 'IMAGE' | 'VIDEO';
  identifier: string;
  mimeType: string;
  width: number;
  height: number;
  /** Video only. */
  durationMs?: number;
}

export interface RevImageRef {
  service: 'IMAGE';
  identifier: string;
  width: number;
  height: number;
}

/** Where something sits on the stage: its centre, size, and turn in degrees. */
export interface RevTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface RevFrame {
  /** A hex colour behind the media, or `blur` for a blurred copy of it. */
  background: string;
  /** Scale 1 fits the whole photo or video inside the stage. */
  media: RevTransform;
}

export const REV_TEXT_STYLES = [
  'classic',
  'strong',
  'serif',
  'mono',
  'neon',
] as const;
export type RevTextStyle = (typeof REV_TEXT_STYLES)[number];

export const REV_TEXT_BACKGROUNDS = ['none', 'solid', 'soft'] as const;
export type RevTextBackground = (typeof REV_TEXT_BACKGROUNDS)[number];

export const REV_TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type RevTextAlign = (typeof REV_TEXT_ALIGNS)[number];

interface RevLayerBase extends RevTransform {
  id: string;
  /** Paint order; higher is on top. */
  z: number;
}

export interface RevTextLayer extends RevLayerBase {
  type: 'text';
  text: string;
  style: RevTextStyle;
  color: string;
  background: RevTextBackground;
  /**
   * The highlight's own colour. Without it (older Revs), a solid highlight
   * takes the text colour and the text turns black or white.
   */
  backgroundColor?: string;
  align: RevTextAlign;
  /** Font size in stage pixels. */
  size: number;
}

/** Sticker looks: 0 white, 1 dark, 2 green. Tapping in the editor cycles. */
export const REV_STICKER_VARIANTS = 3;
/**
 * A Torq post link's card has its own looks: 0 postcard, 1 glass,
 * 2 polaroid, 3 quote. Older versions clamp it to their three link looks.
 */
export const REV_POST_CARD_VARIANTS = 4;
/** A new post card starts as the glass look, like a post in the feed. */
export const REV_POST_CARD_DEFAULT_VARIANT = 1;

export interface RevMentionLayer extends RevLayerBase {
  type: 'mention';
  name: string;
  variant: number;
}

/**
 * What a Torq post or reply showed when it was stuck on, so its card draws
 * at once and still reads after the post changes or goes. Versions without
 * post cards ignore it and draw their small link card.
 */
export interface RevPostSnapshot {
  /** Who wrote it. */
  name: string;
  /** Plain text, cut on a word. Empty for a photo-only or locked post. */
  text: string;
  /** When it was posted, in ms. */
  at?: number;
  /** Its first picture, small: a WebP, JPEG, or PNG data URL. */
  image?: string;
  reply?: boolean;
  /** Subscribers only: the card keeps no text or picture. */
  locked?: boolean;
}

export interface RevLinkLayer extends RevLayerBase {
  type: 'link';
  /** A qortal:// or https:// link. Its card is worked out when shown. */
  url: string;
  variant: number;
  /** Only on a Torq post link. */
  post?: RevPostSnapshot;
}

export interface RevEmojiLayer extends RevLayerBase {
  type: 'emoji';
  emoji: string;
}

export interface RevGifLayer extends RevLayerBase {
  type: 'gif';
  /** A GIF from the GIFs Q-App library: IMAGE, identifier `gif-…`. */
  gif: { name: string; identifier: string };
}

export interface RevPollOption {
  id: string;
  text: string;
}

export interface RevPollLayer extends RevLayerBase {
  type: 'poll';
  question: string;
  options: RevPollOption[];
  variant: number;
}

/**
 * A photo stuck on the Rev, published with it as IMAGE `<rev id>_i<n>`. In
 * the editor and its drafts the identifier is empty: the file is kept beside
 * the edit until Share names it. Torq versions without photo layers drop
 * them (an unknown type) and show the Rev without them; its poster, which
 * their grid and top bar show, still has them.
 */
export interface RevImageLayer extends RevLayerBase {
  type: 'image';
  identifier: string;
  /** The published picture's size in pixels. */
  width: number;
  height: number;
  /** Drawn under the main photo or video, over the background. */
  behind?: true;
}

export type RevLayer =
  | RevTextLayer
  | RevMentionLayer
  | RevLinkLayer
  | RevEmojiLayer
  | RevGifLayer
  | RevPollLayer
  | RevImageLayer;

/**
 * Whose photo layers a list may hold: a published Rev's, named under its
 * identifier, or the editor's own (`local`), not published yet.
 */
export type RevPhotoOwner = { revIdentifier: string } | 'local';

/**
 * What was drawn into a photo Rev's own picture when it was shared: its
 * emoji, the photos stuck over it, and its drawing. Whoever opens the
 * picture itself sees them, so a face covered in Torq stays covered. They
 * stay in `layers` too: Torq draws them again only outside the photo, and
 * versions without this draw them over it, where they already are.
 */
export interface RevBaked {
  /** Ids of the layers drawn into the photo where they are now. */
  layers: string[];
  /** The drawing is in the photo too. */
  drawing?: true;
}

/** A layer that can be drawn into a photo Rev's picture to cover it. */
export function isRevBakeable(layer: RevLayer): boolean {
  return layer.type === 'emoji' || (layer.type === 'image' && !layer.behind);
}

export interface RevDocument {
  version: typeof REV_DOCUMENT_VERSION;
  name: string;
  createdAt: number;
  media: RevMedia;
  poster: RevImageRef;
  frame: RevFrame;
  /** Drawing over the media: a transparent PNG the size of the stage. */
  drawing?: RevImageRef;
  /** How long the Rev plays: a photo's time on screen, or the video's length. */
  durationMs: number;
  layers: RevLayer[];
  mentions: string[];
  /**
   * The emoji its like button shows instead of the heart, chosen by the
   * poster. A like is the same either way.
   */
  likeEmoji?: string;
  /** Photo Revs only: what is drawn into the photo itself. */
  baked?: RevBaked;
}

export const REV_TEXT_MIN_SIZE = 28;
export const REV_TEXT_MAX_SIZE = 200;
export const REV_TEXT_DEFAULT_SIZE = 72;
export const REV_MIN_SCALE = 0.2;
export const REV_MAX_SCALE = 8;
export const REV_DEFAULT_BACKGROUND = 'blur';
/**
 * A photo layer at scale 1 fits inside a square this many stage pixels
 * wide, which keeps it under the widest a layer's box may be.
 */
export const REV_PHOTO_BOX = 900;
/** How wide a new photo layer starts, as a share of the stage. */
export const REV_PHOTO_START_WIDTH = 0.6;
/** Suffix of a photo layer's IMAGE identifier, before its number. */
const REV_PHOTO_SUFFIX = '_i';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const QDN_IDENTIFIER = /^[\w.~!-]{1,64}$/;
const LAYER_ID = /^[\w-]{1,32}$/;
// Control characters, and the bidi controls that can reorder what a reader
// sees. Line feed (10) is the one control a caption keeps.
function isControlCode(code: number): boolean {
  return (
    code < 32 ||
    code === 127 ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

export function isRevColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

export function isRevIdentifier(value: unknown): value is string {
  return typeof value === 'string' && QDN_IDENTIFIER.test(value);
}

export function isRevMentionName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 40 &&
    value === value.trim() &&
    !Array.from(value).some(
      (char) =>
        isControlCode(char.codePointAt(0)!) || char === '<' || char === '>'
    )
  );
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  if (!finite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Degrees between -180 and 180. */
export function normalizeRotation(value: unknown): number {
  if (!finite(value)) return 0;
  const turned = ((((value + 180) % 360) + 360) % 360) - 180;
  return Object.is(turned, -0) ? 0 : turned;
}

/** A centre may sit off the stage by up to one stage, never further. */
export function normalizeTransform(
  value: unknown,
  fallback: RevTransform = {
    x: REV_STAGE_WIDTH / 2,
    y: REV_STAGE_HEIGHT / 2,
    scale: 1,
    rotation: 0,
  }
): RevTransform {
  const source = record(value) ?? {};
  return {
    x: clamp(source.x, -REV_STAGE_WIDTH, REV_STAGE_WIDTH * 2, fallback.x),
    y: clamp(source.y, -REV_STAGE_HEIGHT, REV_STAGE_HEIGHT * 2, fallback.y),
    scale: clamp(source.scale, REV_MIN_SCALE, REV_MAX_SCALE, fallback.scale),
    rotation: normalizeRotation(source.rotation ?? fallback.rotation),
  };
}

export function cleanRevText(value: unknown): string {
  if (typeof value !== 'string') return '';
  // By code point, so the cut never splits an emoji in half.
  return Array.from(value.replace(/\r\n?/g, '\n'))
    .filter((char) => char === '\n' || !isControlCode(char.codePointAt(0)!))
    .slice(0, REV_MAX_TEXT_CHARS)
    .join('')
    .trim();
}

function normalizeTextLayer(
  source: Record<string, unknown>,
  index: number
): RevTextLayer | null {
  const text = cleanRevText(source.text);
  if (!text) return null;
  return {
    ...layerBase(source, index),
    type: 'text',
    text,
    style: oneOf(source.style, REV_TEXT_STYLES, 'classic'),
    color: isRevColor(source.color) ? source.color : '#ffffff',
    background: oneOf(source.background, REV_TEXT_BACKGROUNDS, 'none'),
    ...(isRevColor(source.backgroundColor) && {
      backgroundColor: source.backgroundColor,
    }),
    align: oneOf(source.align, REV_TEXT_ALIGNS, 'center'),
    size: clamp(
      source.size,
      REV_TEXT_MIN_SIZE,
      REV_TEXT_MAX_SIZE,
      REV_TEXT_DEFAULT_SIZE
    ),
  };
}

export const REV_LINK_MAX_CHARS = 500;
export const REV_POLL_QUESTION_CHARS = 120;
export const REV_POLL_OPTION_CHARS = 40;
export const REV_POLL_MIN_OPTIONS = 2;
export const REV_POLL_MAX_OPTIONS = 4;

const SAFE_LINK = /^(qortal|https):\/\/[^\s<>"'`]+$/i;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;
const POLL_OPTION_ID = /^[\w-]{1,16}$/;

function layerBase(source: Record<string, unknown>, index: number) {
  return {
    id:
      typeof source.id === 'string' && LAYER_ID.test(source.id)
        ? source.id
        : `layer-${index}`,
    z: Math.round(clamp(source.z, -1000, 1000, index)),
    ...normalizeTransform(source),
  };
}

function variantOf(value: unknown, count = REV_STICKER_VARIANTS): number {
  return Math.round(clamp(value, 0, count - 1, 0));
}

/** A link to a Torq (or Quitter) post or reply: it gets a post card. */
export function isRevPostLink(url: string): boolean {
  return parseTorqPostLink(url) !== null;
}

/** How many looks a sticker has; tapping it in the editor cycles them. */
export function stickerVariantCount(layer: {
  type: string;
  url?: string;
}): number {
  return layer.type === 'link' && layer.url && isRevPostLink(layer.url)
    ? REV_POST_CARD_VARIANTS
    : REV_STICKER_VARIANTS;
}

/** The look a sticker turns to when tapped in the editor. */
export function nextStickerVariant(layer: {
  type: string;
  url?: string;
  variant: number;
}): number {
  return (layer.variant + 1) % stickerVariantCount(layer);
}

export const REV_POST_TEXT_CHARS = 280;
/** The latest time a Date can hold. */
const MAX_TIME = 8.64e15;

/** A post's time a Date can show: anything else would print as NaN. */
export function isRevPostTime(value: unknown): value is number {
  return finite(value) && value > 0 && value <= MAX_TIME;
}
/** A post card's picture travels inside the Rev's document, so it is small. */
export const REV_POST_IMAGE_MAX_BYTES = 48 * 1024;

const POST_IMAGE =
  /^data:image\/(?:webp|jpeg|png);base64,((?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?)$/;

/** A post card's picture: a base64 WebP, JPEG, or PNG within the size cap. */
export function isRevPostImage(value: unknown): value is string {
  // Measured first, so a huge string never reaches the pattern.
  if (
    typeof value !== 'string' ||
    value.length > REV_POST_IMAGE_MAX_BYTES * 2
  ) {
    return false;
  }
  const data = POST_IMAGE.exec(value)?.[1];
  if (!data) return false;
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return (data.length / 4) * 3 - padding <= REV_POST_IMAGE_MAX_BYTES;
}

/**
 * A post card's snapshot, or null. A snapshot names who wrote the post; on
 * a plain post link that must be the link's own author. A reply link names
 * the post replied to, so its reply's author can't be checked here.
 */
function normalizePostSnapshot(
  value: unknown,
  url: string
): RevPostSnapshot | null {
  const source = record(value);
  const link = parseTorqPostLink(url);
  if (!source || !link) return null;
  const { name, text, at, image, reply, locked } = source;
  if (!isRevMentionName(name) || typeof text !== 'string') return null;
  if (!link.focusId && name !== link.name) return null;
  if (image !== undefined && !isRevPostImage(image)) return null;
  for (const flag of [reply, locked]) {
    if (flag !== undefined && typeof flag !== 'boolean') return null;
  }
  // A locked post's words and pictures are for its subscribers only.
  return {
    name,
    text: locked ? '' : limitChars(cleanRevText(text), REV_POST_TEXT_CHARS),
    // A bad time loses only the date, not the card.
    ...(isRevPostTime(at) && { at: Math.round(at) }),
    ...(!locked && isRevPostImage(image) && { image }),
    ...(reply === true && { reply: true }),
    ...(locked === true && { locked: true }),
  };
}

/** A qortal:// or https:// link that is safe to show and open, or ''. */
export function cleanRevLink(value: unknown): string {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  return url.length <= REV_LINK_MAX_CHARS && SAFE_LINK.test(url) ? url : '';
}

export function isRevEmoji(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 16 &&
    EMOJI.test(value) &&
    Array.from(value).every((char) => !isControlCode(char.codePointAt(0)!))
  );
}

// Not in the ES2020 types this builds with, but in every browser Torq runs in.
type GraphemeSegmenter = new (
  locale?: string,
  options?: { granularity: 'grapheme' }
) => { segment: (input: string) => Iterable<unknown> };

/** One emoji on its own (a flag or a family counts as one), for a like. */
export function isRevLikeEmoji(value: unknown): value is string {
  if (!isRevEmoji(value)) return false;
  const Segmenter = (Intl as unknown as { Segmenter?: GraphemeSegmenter })
    .Segmenter;
  if (Segmenter) {
    const graphemes = new Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(graphemes.segment(value)).length === 1;
  }
  return !/[\p{L}\s]/u.test(value) && Array.from(value).length <= 8;
}

/** Text cut to `max` characters without splitting an emoji. */
function limitChars(text: string, max: number): string {
  return Array.from(text).slice(0, max).join('').trim();
}

function normalizePollOptions(value: unknown): RevPollOption[] | null {
  if (!Array.isArray(value)) return null;
  const options: RevPollOption[] = [];
  const ids = new Set<string>();
  for (const [index, item] of value.slice(0, REV_POLL_MAX_OPTIONS).entries()) {
    const source = record(item);
    const text = limitChars(cleanRevText(source?.text), REV_POLL_OPTION_CHARS);
    if (!text) continue;
    let id =
      typeof source?.id === 'string' && POLL_OPTION_ID.test(source.id)
        ? source.id
        : `o${index}`;
    if (ids.has(id)) id = `o${index}`;
    ids.add(id);
    options.push({ id, text });
  }
  return options.length >= REV_POLL_MIN_OPTIONS ? options : null;
}

/** A photo layer's IMAGE identifier: `<rev id>_i<place>`, from 0. */
export function revPhotoIdentifier(revIdentifier: string, place: number) {
  return `${revIdentifier}${REV_PHOTO_SUFFIX}${place}`;
}

/** Whether `identifier` names one of this Rev's photo layers. */
export function isRevPhotoIdentifier(
  identifier: unknown,
  revIdentifier: string
): identifier is string {
  if (!isRevIdentifier(identifier) || !isRevIdentifier(revIdentifier)) {
    return false;
  }
  const prefix = `${revIdentifier}${REV_PHOTO_SUFFIX}`;
  return (
    identifier.startsWith(prefix) &&
    /^\d{1,2}$/.test(identifier.slice(prefix.length))
  );
}

/**
 * A photo layer, or null. A published one must name a picture of this very
 * Rev, so a document can't make viewers fetch someone else's files; one in
 * the editor has no identifier yet.
 */
function normalizeImageLayer(
  source: Record<string, unknown>,
  index: number,
  owner: RevPhotoOwner | undefined
): RevImageLayer | null {
  if (!owner) return null;
  const identifier = source.identifier;
  if (
    owner === 'local'
      ? identifier !== ''
      : !isRevPhotoIdentifier(identifier, owner.revIdentifier)
  ) {
    return null;
  }
  const width = positiveSize(source.width);
  const height = positiveSize(source.height);
  if (!width || !height) return null;
  return {
    ...layerBase(source, index),
    type: 'image',
    identifier: identifier as string,
    width,
    height,
    ...(source.behind === true && { behind: true }),
  };
}

function normalizeLayer(
  source: Record<string, unknown>,
  index: number,
  photos: RevPhotoOwner | undefined
): RevLayer | null {
  switch (source.type) {
    case 'image':
      return normalizeImageLayer(source, index, photos);
    case 'text':
      return normalizeTextLayer(source, index);
    case 'mention':
      return isRevMentionName(source.name)
        ? {
            ...layerBase(source, index),
            type: 'mention',
            name: source.name,
            variant: variantOf(source.variant),
          }
        : null;
    case 'link': {
      const url = cleanRevLink(source.url);
      if (!url) return null;
      const post = normalizePostSnapshot(source.post, url);
      return {
        ...layerBase(source, index),
        type: 'link',
        url,
        variant: variantOf(
          source.variant,
          stickerVariantCount({ type: 'link', url })
        ),
        ...(post && { post }),
      };
    }
    case 'emoji':
      return isRevEmoji(source.emoji)
        ? { ...layerBase(source, index), type: 'emoji', emoji: source.emoji }
        : null;
    case 'gif': {
      const gif = record(source.gif);
      return gif &&
        isRevMentionName(gif.name) &&
        isRevIdentifier(gif.identifier) &&
        gif.identifier.startsWith('gif-')
        ? {
            ...layerBase(source, index),
            type: 'gif',
            gif: { name: gif.name, identifier: gif.identifier },
          }
        : null;
    }
    case 'poll': {
      const options = normalizePollOptions(source.options);
      return options
        ? {
            ...layerBase(source, index),
            type: 'poll',
            question: limitChars(
              cleanRevText(source.question),
              REV_POLL_QUESTION_CHARS
            ),
            options,
            variant: variantOf(source.variant),
          }
        : null;
    }
    default:
      return null;
  }
}

/**
 * Layers this version can draw, in paint order. Others are dropped, and so
 * is any poll after the first: a Rev's votes are counted under the Rev.
 * Photo layers are kept only when `photos` says whose they may be, up to
 * REV_MAX_PHOTO_LAYERS, each naming a different picture.
 */
export function normalizeRevLayers(
  value: unknown,
  photos?: RevPhotoOwner
): RevLayer[] {
  if (!Array.isArray(value)) return [];
  const layers: RevLayer[] = [];
  let hasPoll = false;
  const pictures = new Set<string>();
  let photoCount = 0;
  for (const [index, item] of value.slice(0, REV_MAX_LAYERS).entries()) {
    const source = record(item);
    if (!source) continue;
    const layer = normalizeLayer(source, index, photos);
    if (!layer) continue;
    if (layer.type === 'poll') {
      if (hasPoll) continue;
      hasPoll = true;
    }
    if (layer.type === 'image') {
      if (photoCount >= REV_MAX_PHOTO_LAYERS) continue;
      // The editor's photos have no identifier yet; they are kept by layer id.
      if (layer.identifier && pictures.has(layer.identifier)) continue;
      pictures.add(layer.identifier);
      photoCount += 1;
    }
    layers.push(layer);
  }
  return sortRevLayers(layers);
}

/** How many photo layers a Rev holds. */
export function countRevPhotos(layers: readonly { type: string }[]): number {
  return layers.filter((layer) => layer.type === 'image').length;
}

/**
 * `id` moved to the top (`front`) or the bottom (`back`) of the paint
 * order, with every z renumbered from 0 so repeated moves never run past
 * the range a document may hold.
 */
export function restackRevLayer<T extends { id: string; z: number }>(
  layers: T[],
  id: string,
  to: 'front' | 'back'
): T[] {
  const sorted = sortRevLayers(layers);
  const moving = sorted.find((layer) => layer.id === id);
  if (!moving) return layers;
  const others = sorted.filter((layer) => layer !== moving);
  const order = to === 'front' ? [...others, moving] : [moving, ...others];
  return order.map((layer, z) => (layer.z === z ? layer : { ...layer, z }));
}

export function sortRevLayers<T extends { z: number }>(layers: T[]): T[] {
  return layers
    .map((layer, index) => ({ layer, index }))
    .sort((a, b) => a.layer.z - b.layer.z || a.index - b.index)
    .map(({ layer }) => layer);
}

function positiveSize(value: unknown): number | null {
  if (!finite(value) || value <= 0 || value > 20_000) return null;
  return Math.round(value);
}

function normalizeMedia(value: unknown): RevMedia | null {
  const source = record(value);
  if (!source) return null;
  const type = source.type;
  if (type !== 'image' && type !== 'video') return null;
  const service = type === 'image' ? 'IMAGE' : 'VIDEO';
  if (source.service !== service) return null;
  if (!isRevIdentifier(source.identifier)) return null;
  const width = positiveSize(source.width);
  const height = positiveSize(source.height);
  if (!width || !height) return null;

  const mimeType =
    typeof source.mimeType === 'string' &&
    source.mimeType.startsWith(`${type}/`) &&
    source.mimeType.length <= 100
      ? source.mimeType
      : type === 'image'
        ? 'image/jpeg'
        : 'video/mp4';

  const media: RevMedia = {
    type,
    service,
    identifier: source.identifier,
    mimeType,
    width,
    height,
  };
  if (type === 'video') {
    if (
      !finite(source.durationMs) ||
      source.durationMs <= 0 ||
      source.durationMs > REV_MAX_VIDEO_MS + REV_VIDEO_GRACE_MS
    ) {
      return null;
    }
    media.durationMs = Math.round(source.durationMs);
  }
  return media;
}

function normalizeImageRef(value: unknown): RevImageRef | null {
  const source = record(value);
  if (!source || source.service !== 'IMAGE') return null;
  if (!isRevIdentifier(source.identifier)) return null;
  const width = positiveSize(source.width);
  const height = positiveSize(source.height);
  if (!width || !height) return null;
  return { service: 'IMAGE', identifier: source.identifier, width, height };
}

export function normalizeRevFrame(value: unknown): RevFrame {
  const source = record(value) ?? {};
  const background =
    source.background === REV_DEFAULT_BACKGROUND ||
    isRevColor(source.background)
      ? (source.background as string)
      : REV_DEFAULT_BACKGROUND;
  return { background, media: normalizeTransform(source.media) };
}

export function normalizeRevMentions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  for (const item of value) {
    if (!isRevMentionName(item)) continue;
    if (names.some((name) => name.toLowerCase() === item.toLowerCase())) {
      continue;
    }
    names.push(item);
    if (names.length >= REV_MAX_MENTIONS) break;
  }
  return names;
}

/**
 * A Rev this version can play, or null. `expectedName` is the publisher the
 * resource was found under; a document claiming someone else is refused.
 * `revIdentifier` is the identifier it was found under: only photo layers
 * named under it are kept, and none without it.
 */
export function normalizeRevDocument(
  value: unknown,
  expectedName?: string,
  revIdentifier?: string
): RevDocument | null {
  const source = record(value);
  if (!source || source.version !== REV_DOCUMENT_VERSION) return null;
  if (typeof source.name !== 'string' || !source.name) return null;
  if (expectedName && source.name !== expectedName) return null;

  const media = normalizeMedia(source.media);
  const poster = normalizeImageRef(source.poster);
  if (!media || !poster) return null;
  const drawing = normalizeImageRef(source.drawing);

  const createdAt =
    finite(source.createdAt) && source.createdAt > 0
      ? Math.round(source.createdAt)
      : 0;
  const durationMs =
    media.type === 'video'
      ? media.durationMs!
      : Math.round(
          clamp(
            source.durationMs,
            REV_MIN_IMAGE_DURATION_MS,
            REV_MAX_IMAGE_DURATION_MS,
            REV_IMAGE_DURATION_MS
          )
        );

  const layers = normalizeRevLayers(
    source.layers,
    revIdentifier ? { revIdentifier } : undefined
  );
  const baked =
    media.type === 'image'
      ? normalizeRevBaked(source.baked, layers, Boolean(drawing))
      : null;

  return {
    version: REV_DOCUMENT_VERSION,
    name: source.name,
    createdAt,
    media,
    poster,
    frame: normalizeRevFrame(source.frame),
    ...(drawing && { drawing }),
    durationMs,
    layers,
    mentions: normalizeRevMentions(source.mentions),
    ...(isRevLikeEmoji(source.likeEmoji) && { likeEmoji: source.likeEmoji }),
    ...(baked && { baked }),
  };
}

/**
 * What a document says is in its photo: only layers it has that can be
 * drawn in, each once, and the drawing only when it has one.
 */
export function normalizeRevBaked(
  value: unknown,
  layers: RevLayer[],
  hasDrawing: boolean
): RevBaked | null {
  const source = record(value);
  if (!source) return null;
  const bakeable = new Set(
    layers.filter(isRevBakeable).map((layer) => layer.id)
  );
  const ids = Array.isArray(source.layers)
    ? [
        ...new Set(
          source.layers.filter(
            (id): id is string => typeof id === 'string' && bakeable.has(id)
          )
        ),
      ]
    : [];
  const drawing = hasDrawing && source.drawing === true;
  if (!ids.length && !drawing) return null;
  return { layers: ids, ...(drawing && { drawing: true as const }) };
}

// Same two forms posts use: @{name with spaces} and @plainname.
const MENTION_PATTERN = /@\{([^}]+)\}|(?:^|\s)@([a-zA-Z0-9_-]+)(?=\s|$)/g;

/**
 * Names a Rev mentions, first one first: @mentions written in its text and
 * mention stickers.
 */
export function extractRevMentions(
  layers: Array<{ type?: string; text?: string; name?: string }>
): string[] {
  const found: string[] = [];
  for (const layer of layers) {
    if (layer.type === 'mention' && layer.name) {
      found.push(layer.name);
      continue;
    }
    for (const match of (layer.text ?? '').matchAll(MENTION_PATTERN)) {
      const name = (match[1] ?? match[2] ?? '').trim();
      if (name) found.push(name);
    }
  }
  return normalizeRevMentions(found);
}

// The #tags the viewer lets you tap: a hash starting a word.
const HASHTAG_PATTERN = /(?:^|\s)(#\w+)/g;

/** #tags written in a Rev's captions, first one first, each once. */
export function extractRevHashtags(
  layers: Array<{ type?: string; text?: string }>
): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  for (const layer of layers) {
    if (layer.type !== 'text') continue;
    for (const match of (layer.text ?? '').matchAll(HASHTAG_PATTERN)) {
      const key = match[1].toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(match[1]);
    }
  }
  return found;
}
