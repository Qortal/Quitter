import { decodeLinkPart, readQdnJson } from './qtubeLinks';

declare const qortalRequest: (params: {
  action: string;
  name?: string;
  service?: string;
  identifier?: string;
  qortalLink?: string;
}) => Promise<unknown>;

export interface SubwireArticleRef {
  name: string;
  identifier: string;
  url: string;
}

export interface SubwireArticlePreview {
  author: string;
  title: string;
  excerpt: string;
  coverImage?: string;
  createdAt: number | null;
  url: string;
}

const SUBWIRE_APP_RE =
  /qortal:\/\/(?:use-embed\/)?APP\/SubWire\/(?:publication|article)\/([^/\s?#]+)\/([^/\s?#]+)/i;
const SUBWIRE_LINK_RE =
  /qortal:\/\/(?:use-embed\/)?APP\/SubWire\/(?:publication|article)\/[^\s]+/gi;

const PREVIEW_TTL_MS = 5 * 60 * 1000;
const previewCache = new Map<
  string,
  { at: number; preview: SubwireArticlePreview | null; missing: boolean }
>();
const previewInflight = new Map<string, Promise<SubwireArticlePreview | null>>();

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
  const name = decodeLinkPart(match[1]).trim();
  const identifier = decodeLinkPart(match[2]).trim();
  if (!name || !identifier) {
    return null;
  }
  return { name, identifier, url };
}

export function findSubwireArticleLinks(text: string): SubwireArticleRef[] {
  const found: SubwireArticleRef[] = [];
  const seen = new Set<string>();
  const matches = text.match(SUBWIRE_LINK_RE) || [];

  for (const raw of matches) {
    const url = stripTrailingPunctuation(raw);
    const after = text[text.indexOf(url) + url.length];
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

export function subwireArticleExcerpt(documentValue: Record<string, unknown>): string {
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
  };
}

async function fetchArticleDocument(
  ref: SubwireArticleRef
): Promise<Record<string, unknown> | null> {
  try {
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name: ref.name,
      service: 'DOCUMENT',
      identifier: ref.identifier,
    });
    return readQdnJson(response);
  } catch {
    try {
      const response = await fetch(
        `/arbitrary/DOCUMENT/${encodeURIComponent(ref.name)}/${encodeURIComponent(ref.identifier)}`
      );
      if (!response.ok) {
        return null;
      }
      return readQdnJson(await response.json());
    } catch {
      return null;
    }
  }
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
      const documentValue = await fetchArticleDocument(ref);
      if (!documentValue) {
        previewCache.set(cacheKey, {
          at: Date.now(),
          preview: null,
          missing: true,
        });
        return null;
      }
      const preview = toPreview(ref, documentValue);
      previewCache.set(cacheKey, {
        at: Date.now(),
        preview,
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
