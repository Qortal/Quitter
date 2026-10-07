import { qortalAvatarUrl } from './mentionSearch';
import {
  openableQortalLink,
  type QortalPublishedService,
} from './qortalAppLinks';

declare const qortalRequest: (params: {
  action: string;
  name?: string;
  service?: string;
  identifier?: string;
  default?: boolean;
  includeMetadata?: boolean;
  exactMatchNames?: boolean;
  limit?: number;
  qortalLink?: string;
}) => Promise<unknown>;

export interface QortalAppMetadata {
  name: string;
  service: QortalPublishedService;
  title: string;
  description: string;
  category: string;
  avatarUrl: string;
}

const metadataCache = new Map<
  string,
  { at: number; metadata: QortalAppMetadata | null }
>();
const metadataInflight = new Map<string, Promise<QortalAppMetadata | null>>();
const PREVIEW_TTL_MS = 5 * 60 * 1000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fromResource(
  value: unknown,
  fallback: QortalAppMetadata
): QortalAppMetadata {
  const resource = asRecord(value);
  const metadata = asRecord(resource?.metadata) || asRecord(value);
  const title =
    readText(metadata?.title) || readText(resource?.title) || fallback.title;
  const description =
    readText(metadata?.description) ||
    readText(resource?.description) ||
    fallback.description;
  const category =
    readText(metadata?.categoryName) ||
    readText(metadata?.category) ||
    fallback.category;
  return {
    ...fallback,
    title,
    description,
    category,
  };
}

async function searchPublishedResource(
  service: QortalPublishedService,
  name: string
): Promise<unknown> {
  try {
    const response = await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service,
      name,
      default: true,
      includeMetadata: true,
      exactMatchNames: true,
      limit: 1,
    });
    if (Array.isArray(response) && response[0]) {
      return response[0];
    }
  } catch {
    // Fall through to HTTP.
  }

  try {
    const params = new URLSearchParams({
      service,
      name,
      exactmatchnames: 'true',
      includemetadata: 'true',
      default: 'true',
      limit: '1',
      mode: 'LATEST',
    });
    const response = await fetch(`/arbitrary/resources/search?${params}`);
    if (response.ok) {
      const json = await response.json();
      if (Array.isArray(json) && json[0]) {
        return json[0];
      }
    }
  } catch {
    // Fall through to metadata.
  }

  try {
    const response = await qortalRequest({
      action: 'GET_QDN_RESOURCE_METADATA',
      name,
      service,
    });
    if (response) {
      return response;
    }
  } catch {
    // Ignore.
  }

  try {
    const response = await fetch(
      `/arbitrary/metadata/${service}/${encodeURIComponent(name)}`
    );
    if (response.ok) {
      return await response.json();
    }
  } catch {
    return null;
  }

  return null;
}

export async function fetchQortalAppMetadata(
  service: QortalPublishedService,
  name: string,
  force = false
): Promise<QortalAppMetadata | null> {
  const cacheKey = `${service}:${name}`.toLowerCase();
  const cached = metadataCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < PREVIEW_TTL_MS) {
    return cached.metadata;
  }
  if (!force && metadataInflight.has(cacheKey)) {
    return metadataInflight.get(cacheKey) || null;
  }

  const fallback: QortalAppMetadata = {
    name,
    service,
    title: name,
    description: '',
    category: '',
    avatarUrl: qortalAvatarUrl(name),
  };

  const request = (async () => {
    try {
      const resource = await searchPublishedResource(service, name);
      const metadata = resource ? fromResource(resource, fallback) : fallback;
      metadataCache.set(cacheKey, { at: Date.now(), metadata });
      return metadata;
    } catch {
      metadataCache.set(cacheKey, { at: Date.now(), metadata: fallback });
      return fallback;
    } finally {
      metadataInflight.delete(cacheKey);
    }
  })();

  metadataInflight.set(cacheKey, request);
  return request;
}

export async function openQortalAppOrWebsite(url: string) {
  await qortalRequest({
    action: 'OPEN_NEW_TAB',
    qortalLink: openableQortalLink(url),
  });
}

export function resetQortalAppMetadataCache() {
  metadataCache.clear();
  metadataInflight.clear();
}
