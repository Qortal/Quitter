import { objectToBase64 } from 'qapp-core';
import {
  invalidateQdnSearchesForIdentifier,
  searchQdnResources,
  type QdnSearchParams,
} from './qdnResourceSearch';
import { readQdnJson } from './qtubeLinks';
import type { SubscreenTitleRef } from './subscreenLinks';
import type { QdnSearchLists } from './qappTypes';
import { subscreenTitleHash } from './subscreenHash';

export { subscreenHash, subscreenTitleHash } from './subscreenHash';

declare const qortalRequest: (params: {
  action: string;
  name: string;
  service: string;
  identifier: string;
}) => Promise<unknown>;

const RATING_BASE = 'subscreen_rating_';
const RATING_PAGE = 100;
const RATING_PAGES = 5;

type Lists = QdnSearchLists;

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

export function subscreenRatingIdentifier(ref: SubscreenTitleRef): string {
  return `${RATING_BASE}${subscreenTitleHash(ref.service, ref.name, ref.identifier)}`;
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The trailing ` score:N[ cleared]` part Subscreen writes, so the title before it never matches. */
function ratingTail(description: string): string {
  const at = description.lastIndexOf(' score:');
  return at >= 0 ? description.slice(at + 1) : description;
}

/**
 * A rater's score from a search hit: 1-10, 0 for a withdrawn rating (score 0
 * or `cleared`, as Subscreen writes it), null when the hit doesn't say.
 */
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
  const tail = ratingTail(description);
  if (/^score:0(?![\d.])|\bcleared\s*$/i.test(tail)) {
    return { publisher, score: 0 };
  }
  const title = readText(row.metadata?.title) || readText(row.title);
  const described = tail.match(/^score:(\d+(?:\.\d+)?)/i);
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
  // One score per rater, the newest; null once they withdrew it.
  const scores = new Map<string, number | null>();
  for (const hit of hits) {
    const row = hit as { identifier?: unknown };
    if (readText(row.identifier).trim() && readText(row.identifier) !== identifier) {
      continue;
    }
    const parsed = scoreFromHit(hit);
    if (!parsed) continue;
    const key = parsed.publisher.toLowerCase();
    if (!scores.has(key)) scores.set(key, parsed.score || null);
  }
  const values = [...scores.values()].filter((score) => score !== null);
  const count = values.length;
  const average = count ? values.reduce((sum, score) => sum + score, 0) / count : 0;
  const userKey = currentUser?.trim().toLowerCase();
  const userScore = (userKey && scores.get(userKey)) || undefined;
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
    if (data?.score !== undefined && score === 0) return 0;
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
  // Every rater, not just the newest 100: up to 5 pages, as Subscreen reads.
  const hits: unknown[] = [];
  for (let page = 0; page < RATING_PAGES; page += 1) {
    const params: QdnSearchParams = {
      service: 'DOCUMENT',
      identifier,
      prefix: false,
      limit: RATING_PAGE,
      offset: page * RATING_PAGE,
      mode: 'LATEST',
      reverse: true,
      includeMetadata: true,
    };
    const rows = await searchQdnResources(lists, params, {
      fresh: options?.fresh,
    });
    hits.push(...rows);
    if (rows.length < RATING_PAGE) break;
  }
  const enriched = await Promise.all(
    hits.map(async (hit) => {
      if (scoreFromHit(hit)) return hit;
      const row = hit as { name?: unknown; identifier?: unknown };
      const name = readText(row.name).trim();
      const id = readText(row.identifier).trim() || identifier;
      if (!name) return hit;
      const score = await scoreFromDocument(name, id);
      if (score === null) return hit;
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
