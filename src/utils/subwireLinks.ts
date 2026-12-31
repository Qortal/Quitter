import type { PostAttachment } from './qdnAttachments';
import { decodeLinkPart, readQdnJson } from './qtubeLinks';
import {
  renderSubwireArticleHtml,
  restoreSubwireImages,
  type SubwireContentImage,
} from './subwireArticleHtml';

declare const qortalRequest: (params: {
  action: string;
  name?: string;
  service?: string;
  identifier?: string;
  qortalLink?: string;
  groupId?: number;
  base64?: string;
}) => Promise<unknown>;

export interface SubwireArticleRef {
  name: string;
  identifier: string;
  /** The link as written: Open goes there, to the app the link names. */
  url: string;
  /** The link's app part, decoded: SubWire, or a test copy's name. */
  app: string;
}

export interface SubwireArticlePreview {
  author: string;
  title: string;
  excerpt: string;
  coverImage?: string;
  createdAt: number | null;
  url: string;
  /** The group a members-only article is for; null for a public one. */
  groupId: number | null;
}

export interface SubwireArticleMediaRef {
  name: string;
  identifier: string;
  service: string;
  mimeType: string;
  key?: string;
  iv?: string;
}

export interface SubwirePlayableVideo {
  title: string;
  poster?: string;
  filename?: string;
  resource: { name: string; service: string; identifier: string };
  encryption?: {
    encryptionType: 'streamed-v1';
    iv: string;
    key: string;
    mimeType: string;
  };
}

export interface SubwireArticleBody {
  author: string;
  title: string;
  subtitle: string;
  coverImage?: string;
  createdAt: number | null;
  html: string;
  locked: boolean;
  url: string;
  identifier: string;
  name: string;
  media: SubwireArticleMediaRef[];
  groupId?: number;
}

/**
 * SubWire, then the names it is published under to test a new version
 * (GsB is Simon's test copy). A copy reads and writes the same data as
 * SubWire; only its links name the copy.
 */
export const SUBWIRE_APP_NAMES = ['SubWire', 'GsB'];

/**
 * h('subwire') with SubWire's salt, plus '-': the start of every SubWire
 * article identifier, public or group. A test copy's name can publish other
 * things, so its links become SubWire cards only with such an identifier.
 */
export const SUBWIRE_ARTICLE_ID_PREFIX = '7l1NGsWiY0SgPb-';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SUBWIRE_APPS = SUBWIRE_APP_NAMES.map(escapeRegExp).join('|');
const SUBWIRE_APP_RE = new RegExp(
  `qortal:\\/\\/(?:use-embed\\/)?APP\\/(${SUBWIRE_APPS})\\/(?:publication|article)\\/([^/\\s?#]+)\\/([^/\\s?#]+)`,
  'i'
);
const SUBWIRE_LINK_RE = new RegExp(
  `qortal:\\/\\/(?:use-embed\\/)?APP\\/(${SUBWIRE_APPS})\\/(?:publication|article)\\/[^\\s]+`,
  'gi'
);

/** True when a link's app is one of SubWire's test copies, not SubWire. */
export function isSubwireTestCopy(app: string): boolean {
  return app.toLowerCase() !== 'subwire';
}

const PREVIEW_TTL_MS = 5 * 60 * 1000;
const previewCache = new Map<
  string,
  {
    at: number;
    preview: SubwireArticlePreview | null;
    body: SubwireArticleBody | null;
    missing: boolean;
  }
>();
const previewInflight = new Map<
  string,
  Promise<SubwireArticlePreview | null>
>();

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

function safeString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function safeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

export function parseSubwireArticleLink(
  input: string | null | undefined
): SubwireArticleRef | null {
  const url = stripTrailingPunctuation(String(input || '').trim());
  const match = url.match(SUBWIRE_APP_RE);
  if (!match) {
    return null;
  }
  const app = decodeLinkPart(match[1]).trim();
  const name = decodeLinkPart(match[2]).trim();
  const identifier = decodeLinkPart(match[3]).trim();
  if (!name || !identifier) {
    return null;
  }
  if (
    isSubwireTestCopy(app) &&
    !identifier.startsWith(SUBWIRE_ARTICLE_ID_PREFIX)
  ) {
    return null;
  }
  return { name, identifier, url, app };
}

export function findSubwireArticleLinks(text: string): SubwireArticleRef[] {
  const found: SubwireArticleRef[] = [];
  const seen = new Set<string>();

  // Where this link ends, not where the same text first appears: a link
  // can be the start of a longer one earlier in the post.
  for (const match of text.matchAll(SUBWIRE_LINK_RE)) {
    const url = stripTrailingPunctuation(match[0]);
    const after = text[match.index + url.length];
    if (after && !/\s/.test(after)) {
      continue;
    }
    const parsed = parseSubwireArticleLink(url);
    if (!parsed) {
      continue;
    }
    const key = `${parsed.name}:${parsed.identifier}`.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    found.push(parsed);
    if (found.length >= 3) {
      break;
    }
  }

  return found;
}

export function isSubwireArticleLink(url: string): boolean {
  return parseSubwireArticleLink(url) !== null;
}

/**
 * A SubWire article opened where Torq expects a post. A comment's thread
 * names what it is on, and for a comment on an article that is the article
 * itself, so a comment alert can open the article as its first post. The
 * article has a title and content but no post text, so it showed as an
 * empty post. As a post that holds its link, it shows as the article's card.
 * Anything else comes back as it is.
 */
export function subwireArticleAsPost(
  ref: { service: string; name: string; identifier: string },
  data: unknown
): unknown {
  if (
    ref.service !== 'DOCUMENT' ||
    !ref.identifier.startsWith(SUBWIRE_ARTICLE_ID_PREFIX) ||
    !isRecord(data) ||
    typeof data.text === 'string' ||
    (typeof data.title !== 'string' && typeof data.content !== 'string')
  ) {
    return data;
  }
  const name = safeString(data.name) || ref.name;
  const timestamp = safeNumber(data.timestamp);
  return {
    text: `qortal://APP/SubWire/article/${encodeURIComponent(name)}/${encodeURIComponent(ref.identifier)}`,
    name,
    ...(timestamp !== null ? { timestamp } : {}),
  };
}

function embeddedImageDataUrl(value: unknown): string {
  const source = safeString(value).replace(/\s+/g, '');
  if (!source) {
    return '';
  }
  if (
    source.startsWith('data:image/') ||
    source.startsWith('http://') ||
    source.startsWith('https://')
  ) {
    return source;
  }
  const mimeType = source.startsWith('UklGR')
    ? 'image/webp'
    : source.startsWith('iVBORw0KGgo')
      ? 'image/png'
      : source.startsWith('/9j/')
        ? 'image/jpeg'
        : source.startsWith('R0lGOD')
          ? 'image/gif'
          : '';
  return mimeType ? `data:${mimeType};base64,${source}` : '';
}

export function resolveSubwireCoverImage(
  value: unknown,
  fallbackName: string,
  fallbackIdentifier?: string
): string {
  const direct = safeString(value);
  if (
    direct.startsWith('data:') ||
    direct.startsWith('http://') ||
    direct.startsWith('https://')
  ) {
    return direct;
  }
  const embedded = embeddedImageDataUrl(direct);
  if (embedded) {
    return embedded;
  }
  if (direct) {
    return `/arbitrary/IMAGE/${encodeURIComponent(fallbackName)}/${encodeURIComponent(direct)}?async=true`;
  }
  if (!isRecord(value)) {
    return '';
  }
  const fromObject =
    embeddedImageDataUrl(value.src) ||
    embeddedImageDataUrl(value.data) ||
    embeddedImageDataUrl(value.base64) ||
    embeddedImageDataUrl(value.url);
  if (fromObject) {
    return fromObject;
  }
  const service = safeString(value.service) || 'IMAGE';
  const name = safeString(value.name) || fallbackName;
  const identifier = safeString(value.identifier) || fallbackIdentifier || '';
  if (name && identifier && !embeddedImageDataUrl(value.src)) {
    if (safeString(value.src) || safeString(value.data)) {
      return '';
    }
    return `/arbitrary/${encodeURIComponent(service)}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}?async=true`;
  }
  return '';
}

export function subwireArticleExcerpt(
  documentValue: Record<string, unknown>
): string {
  const subtitle = safeString(documentValue.subtitle);
  if (subtitle) {
    return subtitle;
  }
  const content = safeString(documentValue.content)
    .replace(/subwire-image:\/\/\d+/g, ' ')
    .replace(/[#*_`>[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (content) {
    return content.length > 280 ? `${content.slice(0, 277)}...` : content;
  }
  return safeString(documentValue.description);
}

function toPreview(
  ref: SubwireArticleRef,
  documentValue: Record<string, unknown>
): SubwireArticlePreview {
  const coverCandidate =
    documentValue.coverImage ||
    documentValue.image ||
    documentValue.thumbnail ||
    documentValue.banner;
  return {
    author: safeString(documentValue.name) || ref.name,
    title: safeString(documentValue.title) || 'SubWire publication',
    excerpt: subwireArticleExcerpt(documentValue),
    coverImage: resolveSubwireCoverImage(
      coverCandidate,
      ref.name,
      ref.identifier
    ),
    createdAt:
      safeNumber(documentValue.timestamp) ||
      safeNumber(documentValue.created) ||
      null,
    url: ref.url,
    groupId: positiveId(documentValue.groupId) ?? null,
  };
}

function contentImages(value: unknown): SubwireContentImage[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is SubwireContentImage => isRecord(item));
}

function readMediaRefs(value: unknown): SubwireArticleMediaRef[] {
  if (!Array.isArray(value)) return [];
  const refs: SubwireArticleMediaRef[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const name = safeString(item.name);
    const identifier = safeString(item.identifier);
    if (!name || !identifier) continue;
    const mimeType = safeString(item.mimeType);
    if (
      mimeType &&
      !mimeType.startsWith('video/') &&
      !mimeType.startsWith('audio/')
    ) {
      continue;
    }
    const key = safeString(item.key);
    const iv = safeString(item.iv);
    refs.push({
      name,
      identifier,
      service: safeString(item.service) || 'DOCUMENT',
      mimeType,
      ...(key ? { key } : {}),
      ...(iv ? { iv } : {}),
    });
  }
  return refs;
}

function resourceRef(
  value: unknown
): { name: string; service: string; identifier: string } | null {
  if (!isRecord(value)) return null;
  const name = safeString(value.name);
  const identifier = safeString(value.identifier);
  if (!name || !identifier) return null;
  return {
    name,
    service: safeString(value.service) || 'FILE',
    identifier,
  };
}

function mediaPoster(value: unknown): string | undefined {
  return embeddedImageDataUrl(value) || undefined;
}

function positiveId(value: unknown): number | undefined {
  const numeric =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

function mediaEncryption(
  item: SubwireArticleMediaRef,
  mimeType: string
): SubwirePlayableVideo['encryption'] {
  if (!item.key || !item.iv) return undefined;
  return {
    encryptionType: 'streamed-v1',
    key: item.key,
    iv: item.iv,
    mimeType,
  };
}

function toBody(
  ref: SubwireArticleRef,
  documentValue: Record<string, unknown>
): SubwireArticleBody {
  const preview = toPreview(ref, documentValue);
  const content = safeString(documentValue.content);
  const locked =
    Boolean(safeString(documentValue.encryptedContent)) && !content;
  const markdown = restoreSubwireImages(
    content,
    contentImages(documentValue.images)
  );
  return {
    author: preview.author,
    title: preview.title,
    subtitle: safeString(documentValue.subtitle),
    coverImage: preview.coverImage,
    createdAt: preview.createdAt,
    html: locked ? '' : renderSubwireArticleHtml(markdown),
    locked,
    url: ref.url,
    identifier: ref.identifier,
    name: ref.name,
    media: locked ? [] : readMediaRefs(documentValue.media),
    groupId: positiveId(documentValue.groupId),
  };
}

async function fetchQdnRaw(
  name: string,
  identifier: string,
  service = 'DOCUMENT'
): Promise<unknown> {
  try {
    return await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service,
      identifier,
    });
  } catch {
    try {
      const response = await fetch(
        `/arbitrary/${encodeURIComponent(service)}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
      );
      if (!response.ok) return null;
      const text = await response.text();
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch {
      return null;
    }
  }
}

async function decryptGroupDocument(
  groupId: number,
  encrypted: string
): Promise<Record<string, unknown> | null> {
  try {
    const decrypted = await qortalRequest({
      action: 'DECRYPT_QORTAL_GROUP_DATA',
      groupId,
      base64: encrypted,
    });
    if (isRecord(decrypted)) return decrypted;
    return readQdnJson(decrypted);
  } catch {
    return null;
  }
}

async function unlockSubwireDocument(
  documentValue: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const encrypted = safeString(documentValue.encryptedContent);
  const groupId = positiveId(documentValue.groupId);
  if (!encrypted || groupId == null) return documentValue;
  const unlocked = await decryptGroupDocument(groupId, encrypted);
  if (!unlocked) return documentValue;
  const content =
    safeString(unlocked.content) || safeString(documentValue.content);
  const media = unlocked.media ?? documentValue.media;
  const hasBody =
    Boolean(content) || (Array.isArray(media) && media.length > 0);
  return {
    ...documentValue,
    title: safeString(unlocked.title) || safeString(documentValue.title),
    subtitle:
      safeString(unlocked.subtitle) || safeString(documentValue.subtitle),
    content,
    images: unlocked.images ?? documentValue.images,
    media,
    coverImage: unlocked.coverImage ?? documentValue.coverImage,
    encryptedContent: hasBody ? '' : encrypted,
  };
}

async function fetchQdnDocument(
  name: string,
  identifier: string,
  service = 'DOCUMENT'
): Promise<Record<string, unknown> | null> {
  return readQdnJson(await fetchQdnRaw(name, identifier, service));
}

async function fetchArticleDocument(
  ref: SubwireArticleRef
): Promise<Record<string, unknown> | null> {
  return fetchQdnDocument(ref.name, ref.identifier);
}

async function readMediaDocument(
  item: SubwireArticleMediaRef,
  groupId?: number
): Promise<Record<string, unknown> | null> {
  const raw = await fetchQdnRaw(
    item.name,
    item.identifier,
    item.service || 'DOCUMENT'
  );
  const parsed = readQdnJson(raw);
  if (parsed && (parsed.videoReference || parsed.audioReference)) {
    return parsed;
  }
  if (groupId == null) return parsed;
  const cipher = typeof raw === 'string' ? raw.trim() : '';
  if (!cipher) return parsed;
  return (await decryptGroupDocument(groupId, cipher)) || parsed;
}

async function resolveOneSubwireMedium(
  item: SubwireArticleMediaRef,
  groupId?: number
): Promise<
  | { video: SubwirePlayableVideo; audio?: undefined }
  | { audio: PostAttachment; video?: undefined }
  | null
> {
  const documentValue = await readMediaDocument(item, groupId);
  if (!documentValue) return null;
  const video = resourceRef(documentValue.videoReference);
  const audio = resourceRef(documentValue.audioReference);
  const mimeType =
    safeString(documentValue.mimeType) ||
    safeString(documentValue.videoType) ||
    item.mimeType;
  if (video && (mimeType.startsWith('video/') || !audio)) {
    const playMime = mimeType.startsWith('video/') ? mimeType : 'video/mp4';
    return {
      video: {
        title: safeString(documentValue.title) || 'Video',
        poster: mediaPoster(documentValue.videoImage),
        filename: safeString(documentValue.filename) || undefined,
        resource: {
          name: video.name,
          service: video.service || 'VIDEO',
          identifier: video.identifier,
        },
        encryption: mediaEncryption(item, playMime),
      },
    };
  }
  if (!audio) return null;
  const playMime = mimeType.startsWith('audio/') ? mimeType : 'audio/mpeg';
  return {
    audio: {
      name: audio.name,
      service: audio.service || 'AUDIO',
      identifier: audio.identifier,
      filename: safeString(documentValue.filename) || 'audio',
      mimeType: playMime,
      title: safeString(documentValue.title) || undefined,
      size:
        typeof documentValue.fileSize === 'number'
          ? documentValue.fileSize
          : undefined,
      ...(item.key ? { key: item.key } : {}),
      ...(item.iv ? { iv: item.iv } : {}),
    },
  };
}

/** Turn a Subwire episode's media list into players Torq can run. */
export async function resolveSubwireArticleMedia(
  media: SubwireArticleMediaRef[],
  groupId?: number
): Promise<{ videos: SubwirePlayableVideo[]; audios: PostAttachment[] }> {
  const resolved = await Promise.all(
    media.map((item) => resolveOneSubwireMedium(item, groupId))
  );
  return {
    videos: resolved.flatMap((item) => (item?.video ? [item.video] : [])),
    audios: resolved.flatMap((item) => (item?.audio ? [item.audio] : [])),
  };
}

export async function fetchSubwireArticle(
  ref: SubwireArticleRef,
  force = false
): Promise<SubwireArticlePreview | null> {
  const cacheKey = `${ref.name}:${ref.identifier}`.toLowerCase();
  const cached = previewCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < PREVIEW_TTL_MS) {
    return cached.missing ? null : cached.preview;
  }
  if (!force && previewInflight.has(cacheKey)) {
    return previewInflight.get(cacheKey) || null;
  }

  const request = (async () => {
    try {
      const fetched = await fetchArticleDocument(ref);
      const documentValue = fetched
        ? await unlockSubwireDocument(fetched)
        : null;
      if (!documentValue) {
        previewCache.set(cacheKey, {
          at: Date.now(),
          preview: null,
          body: null,
          missing: true,
        });
        return null;
      }
      const preview = toPreview(ref, documentValue);
      previewCache.set(cacheKey, {
        at: Date.now(),
        preview,
        body: toBody(ref, documentValue),
        missing: false,
      });
      return preview;
    } catch {
      return cached?.preview ?? null;
    } finally {
      previewInflight.delete(cacheKey);
    }
  })();

  previewInflight.set(cacheKey, request);
  return request;
}

export async function fetchSubwireArticleBody(
  ref: SubwireArticleRef,
  force = false
): Promise<SubwireArticleBody | null> {
  await fetchSubwireArticle(ref, force);
  const cached = previewCache.get(
    `${ref.name}:${ref.identifier}`.toLowerCase()
  );
  return cached?.body ?? null;
}

export function resetSubwirePreviewCache() {
  previewCache.clear();
  previewInflight.clear();
}

export async function openSubwireArticle(url: string) {
  await qortalRequest({
    action: 'OPEN_NEW_TAB',
    qortalLink: url,
  });
}
