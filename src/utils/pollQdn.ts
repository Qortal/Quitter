import { EnumCollisionStrength, objectToBase64 } from 'qapp-core';
import { ENTITY_VOTE } from '../constants/qdn';
import { POLL_VOTE_SEARCH_LIMIT } from '../constants/polls';
import { decodeFetchedVotePayload, readVoteOptionId } from './polls';
import { replyFetchConcurrency } from './qdnResourceSearch';

declare const qortalRequest: (params: {
  action: string;
  service?: string;
  name?: string;
  identifier?: string;
  data64?: string;
  title?: string;
  description?: string;
}) => Promise<unknown>;

export { POLL_VOTE_SEARCH_LIMIT };

export interface PublishedPollVote {
  userName: string;
  optionId: string;
  timestamp: number;
}

export function voteHashStrength() {
  return typeof EnumCollisionStrength.HIGH === 'number'
    ? EnumCollisionStrength.HIGH
    : 14;
}

export async function mapWithLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let next = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        results[index] = await mapper(items[index]);
      }
    })
  );
  return results;
}

function resourceName(resource: {
  name?: string;
  qortalMetadata?: { name?: string };
}): string {
  return (resource.name || resource.qortalMetadata?.name || '').trim();
}

function resourceIdentifier(resource: {
  identifier?: string;
  qortalMetadata?: { identifier?: string };
}): string {
  return (
    resource.identifier ||
    resource.qortalMetadata?.identifier ||
    ''
  ).trim();
}

function resourceTimestamp(resource: {
  updated?: number;
  created?: number;
  qortalMetadata?: { updated?: number; created?: number };
}): number {
  return (
    resource.updated ||
    resource.created ||
    resource.qortalMetadata?.updated ||
    resource.qortalMetadata?.created ||
    0
  );
}

export async function buildVoteIdentifier(
  postIdentifier: string,
  identifierOperations: {
    hashString: (
      value: string,
      strength: unknown
    ) => Promise<string | null | undefined>;
  }
): Promise<string> {
  const strength = voteHashStrength();
  const voteHash = await identifierOperations.hashString(
    ENTITY_VOTE,
    strength
  );
  const postHash = await identifierOperations.hashString(
    postIdentifier,
    strength
  );
  if (!voteHash || !postHash) {
    throw new Error('Failed to create vote identifier');
  }
  return voteHash + postHash;
}

export async function voteOnPoll(
  postIdentifier: string,
  optionId: string,
  identifierOperations: {
    hashString: (
      value: string,
      strength: unknown
    ) => Promise<string | null | undefined>;
  },
  userName: string,
  addNewResources: (listId: string, resources: unknown[]) => void
): Promise<string> {
  if (!userName) {
    throw new Error('A Qortal name is required to vote');
  }
  if (!postIdentifier) {
    throw new Error('Post identifier is required');
  }
  if (!optionId.trim()) {
    throw new Error('A poll option is required');
  }

  const voteIdentifier = await buildVoteIdentifier(
    postIdentifier,
    identifierOperations
  );
  const voteBase64 = await objectToBase64({ optionId });

  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    service: 'DOCUMENT',
    name: userName,
    identifier: voteIdentifier,
    data64: voteBase64,
    title: optionId,
    description: optionId,
  });

  const resource = {
    qortalMetadata: {
      name: userName,
      service: 'DOCUMENT',
      identifier: voteIdentifier,
      size: 100,
      created: Date.now(),
      title: optionId,
      metadata: { title: optionId, description: optionId },
    },
    data: { optionId },
    name: userName,
    identifier: voteIdentifier,
    created: Date.now(),
    title: optionId,
    metadata: { title: optionId, description: optionId },
  };

  addNewResources(`${voteIdentifier}-${userName}`, [resource]);
  addNewResources(voteIdentifier, [resource]);
  return voteIdentifier;
}

export async function resolvePublishedVoteOptionId(
  resource: {
    name?: string;
    identifier?: string;
    data?: unknown;
    title?: unknown;
    description?: unknown;
    metadata?: { title?: unknown; description?: unknown };
    qortalMetadata?: {
      name?: string;
      identifier?: string;
      title?: unknown;
      description?: unknown;
      metadata?: { title?: unknown; description?: unknown };
    };
  },
  options: { fetch?: boolean } = {}
): Promise<string | null> {
  const direct = readVoteOptionId(resource);
  if (direct) return direct;
  if (options.fetch === false) return null;

  const name = resourceName(resource);
  const identifier = resourceIdentifier(resource);
  if (!name || !identifier) return null;

  try {
    const data = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service: 'DOCUMENT',
      identifier,
    });
    return readVoteOptionId({
      ...resource,
      data: decodeFetchedVotePayload(data) ?? data,
    });
  } catch {
    return null;
  }
}

export async function collectPublishedPollVotes(
  resources: unknown[],
  options: { fetch?: boolean; concurrency?: number } = {}
): Promise<PublishedPollVote[]> {
  const fetchMissing = options.fetch !== false;
  const concurrency = options.concurrency ?? replyFetchConcurrency();
  const resolved = await mapWithLimit(
    resources || [],
    concurrency,
    async (entry) => {
      const resource = entry as {
        name?: string;
        identifier?: string;
        data?: unknown;
        title?: unknown;
        description?: unknown;
        metadata?: { title?: unknown; description?: unknown };
        updated?: number;
        created?: number;
        qortalMetadata?: {
          name?: string;
          identifier?: string;
          title?: unknown;
          description?: unknown;
          metadata?: { title?: unknown; description?: unknown };
          updated?: number;
          created?: number;
        };
      };
      const userName = resourceName(resource);
      if (!userName) return null;
      const optionId = await resolvePublishedVoteOptionId(resource, {
        fetch: fetchMissing,
      });
      if (!optionId) return null;
      return {
        userName,
        optionId,
        timestamp: resourceTimestamp(resource),
      };
    }
  );

  const byName = new Map<string, PublishedPollVote>();
  for (const vote of resolved) {
    if (!vote) continue;
    const existing = byName.get(vote.userName);
    if (!existing || vote.timestamp >= existing.timestamp) {
      byName.set(vote.userName, vote);
    }
  }
  return Array.from(byName.values());
}
