import { objectToBase64 } from 'qapp-core';
import {
  invalidateQdnSearchesForIdentifier,
  searchQdnResources,
  type QdnSearchParams,
} from './qdnResourceSearch';
import { readQdnJson } from './qtubeLinks';
import type { SubscreenTitleRef } from './subscreenLinks';

declare const qortalRequest: (params: {
  action: string;
  name: string;
  service: string;
  identifier: string;
}) => Promise<unknown>;

const RATING_BASE = 'subscreen_rating_';

type Lists = {
  fetchResourcesResultsOnly: (
    params: Record<string, unknown>
  ) => Promise<unknown[]>;
};

type PublishResource = {
  name: string;
  service: 'DOCUMENT';
  identifier: string;
  data64: string;
  title: string;
  description: string;
  filename: string;
};

export interface SubscreenRatingSummary {
  average: number;
  count: number;
  userScore?: number;
}

function toInt32(value: number): number {
  const wrapped = value | 0;
  return wrapped;
}

/** Same FNV mix Subscreen uses so a rating published here is the rating there. */
export function subscreenTitleHash(
  service: string,
  name: string,
  identifier: string
): string {
  let h1 = toInt32(0x811c9dc5);
  let h2 = toInt32(0x811c9dc5);
  const input = `${service}:${name}:${identifier}`;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = toInt32(Math.imul(h1 ^ code, 0x01000193));
    h2 = toInt32(Math.imul(h2 ^ (code + i * 13), 0x01000193));
  }
  const hex = (value: number) => (value >>> 0).toString(16).padStart(8, '0');
  return hex(h1) + hex(h2);
}

export function subscreenRatingIdentifier(ref: SubscreenTitleRef): string {
  return `${RATING_BASE}${subscreenTitleHash(ref.service, ref.name, ref.identifier)}`;
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function scoreFromHit(hit: unknown): { publisher: string; score: number } | null {
  if (!hit || typeof hit !== 'object') return null;
  const row = hit as {
    name?: unknown;
    identifier?: unknown;
    metadata?: { title?: unknown; description?: unknown };
    description?: unknown;
    title?: unknown;
  };
  const publisher = readText(row.name).trim();
  if (!publisher) return null;
  const description = readText(row.metadata?.description) || readText(row.description);
  const title = readText(row.metadata?.title) || readText(row.title);
  const described = description.match(/score:(\d+(?:\.\d+)?)/i);
  const titled = title.match(/rating\s+(\d+(?:\.\d+)?)\s*\/\s*10/i);
  const raw = Number(described?.[1] ?? titled?.[1]);
  if (!Number.isFinite(raw) || raw < 1 || raw > 10) return null;
  return { publisher, score: raw };
}

export function summarizeSubscreenRatings(
  hits: unknown[],
  identifier: string,
  currentUser?: string | null
): SubscreenRatingSummary {
  const scores = new Map<string, number>();
  for (const hit of hits) {
    const row = hit as { identifier?: unknown };
    if (readText(row.identifier).trim() && readText(row.identifier) !== identifier) {
      continue;
    }
    const parsed = scoreFromHit(hit);
    if (!parsed) continue;
    const key = parsed.publisher.toLowerCase();
    if (!scores.has(key)) scores.set(key, parsed.score);
  }
  const values = [...scores.values()];
  const count = values.length;
  const average = count ? values.reduce((sum, score) => sum + score, 0) / count : 0;
  const userKey = currentUser?.trim().toLowerCase();
  const userScore = userKey ? scores.get(userKey) : undefined;
  return { average, count, userScore };
}

async function scoreFromDocument(
  name: string,
  identifier: string
): Promise<number | null> {
  if (typeof qortalRequest !== 'function') return null;
  try {
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service: 'DOCUMENT',
      identifier,
    });
    const data = readQdnJson(response);
    const score = Number(data?.score);
    if (!Number.isFinite(score) || score < 1 || score > 10) return null;
    return score;
  } catch {
    return null;
  }
}

export async function loadSubscreenRating(
  lists: Lists | null | undefined,
  ref: SubscreenTitleRef,
  currentUser?: string | null,
  options?: { fresh?: boolean }
): Promise<SubscreenRatingSummary> {
  const identifier = subscreenRatingIdentifier(ref);
  if (!lists) return { average: 0, count: 0 };
  const params: QdnSearchParams = {
    service: 'DOCUMENT',
    identifier,
    prefix: false,
    limit: 100,
    mode: 'LATEST',
    reverse: true,
    includeMetadata: true,
  };
  const hits = await searchQdnResources(lists, params, { fresh: options?.fresh });
  const enriched = await Promise.all(
    hits.map(async (hit) => {
      if (scoreFromHit(hit)) return hit;
      const row = hit as { name?: unknown; identifier?: unknown };
      const name = readText(row.name).trim();
      const id = readText(row.identifier).trim() || identifier;
      if (!name) return hit;
      const score = await scoreFromDocument(name, id);
      if (!score) return hit;
      return {
        ...(hit && typeof hit === 'object' ? hit : {}),
        description: `score:${score}`,
      };
    })
  );
  return summarizeSubscreenRatings(enriched, identifier, currentUser);
}

export async function publishSubscreenRating(
  publishMultipleResources: (resources: PublishResource[]) => Promise<unknown>,
  username: string,
  ref: SubscreenTitleRef,
  score: number
): Promise<void> {
  const titleRef = {
    service: ref.service,
    name: ref.name,
    identifier: ref.identifier,
  };
  await publishMultipleResources([
    {
      name: username,
      service: 'DOCUMENT',
      identifier: subscreenRatingIdentifier(ref),
      data64: await objectToBase64({ titleRef, score }),
      title: `Rating ${score}/10`,
      description: `title:${ref.name}:${ref.identifier} score:${score}`,
      filename: 'rating.json',
    },
  ]);
  invalidateQdnSearchesForIdentifier(subscreenRatingIdentifier(ref));
}
