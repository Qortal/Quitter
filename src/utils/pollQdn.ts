import { EnumCollisionStrength, objectToBase64 } from 'qapp-core';
import { ENTITY_VOTE } from '../constants/qdn';
import { POLL_VOTE_SEARCH_LIMIT } from '../constants/polls';
import {
  ANON_VOTE_TITLE,
  decryptAnonVote,
  encryptAnonVote,
  readAnonVoteBox,
} from './anonPoll';
import { decodeFetchedVotePayload, readVoteOptionId } from './polls';
import { replyFetchConcurrency } from './qdnResourceSearch';
import {
  fetchQdnResource,
  invalidatePollVotes,
  invalidateQdnResource,
} from './qdnMemoryCache';

declare const qortalRequest: (params: {
  action: string;
  service?: string;
  name?: string;
  identifier?: string;
  data64?: string;
  title?: string;
  description?: string;
  groupId?: number;
  base64?: string;
}) => Promise<unknown>;

export const GROUP_VOTE_TITLE = 'group-vote';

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

export function readGroupEncryptedVote(
  data: unknown
): { groupId: number; encryptedContent: string } | null {
  const decoded = decodeFetchedVotePayload(data);
  if (!decoded || typeof decoded !== 'object') return null;
  const record = decoded as { groupId?: unknown; encryptedContent?: unknown };
  const groupId = Number(record.groupId);
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return null;
  if (typeof record.encryptedContent !== 'string' || !record.encryptedContent.trim()) {
    return null;
  }
  return { groupId, encryptedContent: record.encryptedContent };
}

function decodeGroupVotePlaintext(decrypted: unknown): unknown {
  if (decrypted && typeof decrypted === 'object') return decrypted;
  if (typeof decrypted !== 'string') return null;
  const raw = decrypted.trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // Group decrypt returns the same base64 document encrypt accepted.
  }
  try {
    return JSON.parse(decodeURIComponent(escape(atob(raw))));
  } catch {
    return decodeFetchedVotePayload(raw);
  }
}

async function encryptGroupVote(
  payload: unknown,
  groupId: number
): Promise<string> {
  const encrypted = await qortalRequest({
    action: 'ENCRYPT_QORTAL_GROUP_DATA',
    groupId,
    base64: await objectToBase64(payload),
  });
  if (typeof encrypted !== 'string' || !encrypted.trim()) {
    throw new Error('Could not encrypt this vote');
  }
  return encrypted;
}

async function decryptGroupVote(
  encryptedContent: string,
  groupId: number
): Promise<unknown> {
  const decrypted = await qortalRequest({
    action: 'DECRYPT_QORTAL_GROUP_DATA',
    groupId,
    base64: encryptedContent,
  });
  return decodeGroupVotePlaintext(decrypted);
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
  addNewResources: (listId: string, resources: unknown[]) => void,
  voteKey?: string,
  groupId?: number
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
  const anonymous = Boolean(voteKey);
  const choice = anonymous
    ? { anon: 1, box: await encryptAnonVote(optionId, voteKey!) }
    : { optionId };
  const encryptForGroup = Number.isSafeInteger(groupId) && (groupId as number) > 0;
  const publishedTitle = encryptForGroup
    ? GROUP_VOTE_TITLE
    : anonymous
      ? ANON_VOTE_TITLE
      : optionId;
  const publishedData = encryptForGroup
    ? {
        groupId,
        encryptedContent: await encryptGroupVote(choice, groupId as number),
      }
    : choice;
  const voteBase64 = await objectToBase64(publishedData);

  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    service: 'DOCUMENT',
    name: userName,
    identifier: voteIdentifier,
    data64: voteBase64,
    title: publishedTitle,
    description: publishedTitle,
  });

  const resource = {
    qortalMetadata: {
      name: userName,
      service: 'DOCUMENT',
      identifier: voteIdentifier,
      size: 100,
      created: Date.now(),
      title: publishedTitle,
      metadata: { title: publishedTitle, description: publishedTitle },
    },
    data: publishedData,
    name: userName,
    identifier: voteIdentifier,
    created: Date.now(),
    title: publishedTitle,
    metadata: { title: publishedTitle, description: publishedTitle },
  };

  addNewResources(`${voteIdentifier}-${userName}`, [resource]);
  addNewResources(voteIdentifier, [resource]);
  invalidateQdnResource({
    name: userName,
    service: 'DOCUMENT',
    identifier: voteIdentifier,
  });
  invalidatePollVotes(postIdentifier);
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
    const data = await fetchQdnResource({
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

async function readEncryptedVoteOptionId(
  resource: {
    name?: string;
    identifier?: string;
    data?: unknown;
    qortalMetadata?: { name?: string; identifier?: string };
  },
  voteKey: string,
  options: { fetch?: boolean }
): Promise<string | null> {
  const directBox = readAnonVoteBox(decodeFetchedVotePayload(resource.data));
  if (directBox) return decryptAnonVote(directBox, voteKey);
  if (options.fetch === false) return null;

  const name = resourceName(resource);
  const identifier = resourceIdentifier(resource);
  if (!name || !identifier) return null;

  try {
    const data = await fetchQdnResource({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service: 'DOCUMENT',
      identifier,
    });
    const box = readAnonVoteBox(decodeFetchedVotePayload(data) ?? data);
    if (!box) return null;
    return decryptAnonVote(box, voteKey);
  } catch {
    return null;
  }
}

async function loadVoteData(
  resource: {
    name?: string;
    identifier?: string;
    data?: unknown;
    qortalMetadata?: { name?: string; identifier?: string };
  },
  fetchMissing: boolean
): Promise<unknown> {
  const direct = decodeFetchedVotePayload(resource.data);
  if (direct) return direct;
  if (!fetchMissing) return null;
  const name = resourceName(resource);
  const identifier = resourceIdentifier(resource);
  if (!name || !identifier) return null;
  try {
    const data = await fetchQdnResource({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service: 'DOCUMENT',
      identifier,
    });
    return decodeFetchedVotePayload(data) ?? data;
  } catch {
    return null;
  }
}

async function readGroupPollVoteOptionId(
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
  groupId: number,
  voteKey: string | undefined,
  options: { fetch?: boolean }
): Promise<string | null> {
  const data = await loadVoteData(resource, options.fetch !== false);
  const encrypted = readGroupEncryptedVote(data);
  if (encrypted) {
    try {
      const plain = await decryptGroupVote(
        encrypted.encryptedContent,
        encrypted.groupId || groupId
      );
      if (voteKey) {
        const box = readAnonVoteBox(plain);
        if (box) return decryptAnonVote(box, voteKey);
      }
      return readVoteOptionId({ data: plain });
    } catch {
      return null;
    }
  }
  if (voteKey) {
    return readEncryptedVoteOptionId(resource, voteKey, options);
  }
  return resolvePublishedVoteOptionId(resource, options);
}

export async function collectPublishedPollVotes(
  resources: unknown[],
  options: {
    fetch?: boolean;
    concurrency?: number;
    voteKey?: string;
    groupId?: number;
    onVote?: (vote: PublishedPollVote) => void;
  } = {}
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
      const optionId = options.groupId
        ? await readGroupPollVoteOptionId(
            resource,
            options.groupId,
            options.voteKey,
            { fetch: fetchMissing }
          )
        : options.voteKey
          ? await readEncryptedVoteOptionId(resource, options.voteKey, {
              fetch: fetchMissing,
            })
          : await resolvePublishedVoteOptionId(resource, {
              fetch: fetchMissing,
            });
      if (!optionId) return null;
      const vote = {
        userName,
        optionId,
        timestamp: resourceTimestamp(resource),
      };
      options.onVote?.(vote);
      return vote;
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
