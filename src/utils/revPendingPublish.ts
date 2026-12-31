/**
 * Turns the likes and reactions waiting from watching Revs into QDN
 * resources, and publishes them all in one request, so Hub asks once.
 * A like is the same small document a post's like is, keyed to the Rev, so
 * every Torq counts it the usual way; taking one back publishes it empty.
 */
import { EnumCollisionStrength } from 'qapp-core';
import {
  cachedHashString,
  invalidateQdnSearchesForIdentifier,
} from './qdnResourceSearch';
import {
  invalidateLikeSnapshot,
  invalidateQdnResource,
} from './qdnMemoryCache';
import {
  buildRevReplyResource,
  forgetRevReplySearch,
  type PublishRevReplyParams,
  type RevReply,
} from './revReplies';
import type {
  PendingRevActions,
  PendingRevLike,
  PendingRevReaction,
} from '../state/global/revPending';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/** What a like holds, the same as a post's ("this post has been liked"). */
export const REV_LIKE_DATA64 = 'dGhpcyBwb3N0IGhhcyBiZWVuIGxpa2Vk';
/** An empty resource: how QDN takes something back. */
const DELETED_DATA64 = 'RA==';
/**
 * Hub answers once the batch is approved or declined. A host that dropped
 * the request never answers, and every later Approve would wait behind it.
 */
export const REV_BATCH_TIMEOUT_MS = 5 * 60_000;

type Operations = PublishRevReplyParams['identifierOperations'];

// The reply identifier each waiting reaction was first given, by its id. A
// request Hub answers only after Torq stopped waiting can still publish, so
// asking again must overwrite those replies, not add a second copy of each.
// Kept for the visit.
const reactionIdentifiers = new Map<string, string>();

/** Forget the identifiers given to waiting reactions. For tests. */
export function resetRevBatchIdentifiers() {
  reactionIdentifiers.clear();
}

export interface RevBatchResource {
  name: string;
  service: 'DOCUMENT';
  identifier: string;
  data64: string;
  title?: string;
  description?: string;
}

export interface RevBatch {
  userName: string;
  resources: RevBatchResource[];
  likes: { pending: PendingRevLike; identifier: string }[];
  reactions: { pending: PendingRevReaction; reply: RevReply }[];
}

/** hash("like") + hash(Rev identifier), as for posts. */
export async function revLikeIdentifier(
  identifierOperations: Operations,
  revIdentifier: string
): Promise<string> {
  const ops = identifierOperations as unknown as Parameters<
    typeof cachedHashString
  >[0];
  const [likeHash, revHash] = await Promise.all([
    cachedHashString(ops, 'like', EnumCollisionStrength.HIGH),
    cachedHashString(ops, revIdentifier, EnumCollisionStrength.HIGH),
  ]);
  if (!likeHash || !revHash) throw new Error('Failed to create a like');
  return likeHash + revHash;
}

export async function buildRevBatch(
  actions: PendingRevActions,
  {
    userName,
    identifierOperations,
  }: { userName: string; identifierOperations: Operations }
): Promise<RevBatch> {
  const resources: RevBatchResource[] = [];
  const likes: RevBatch['likes'] = [];
  for (const pending of Object.values(actions.likes)) {
    const identifier = await revLikeIdentifier(
      identifierOperations,
      pending.revIdentifier
    );
    resources.push({
      name: userName,
      service: 'DOCUMENT',
      identifier,
      data64: pending.liked ? REV_LIKE_DATA64 : DELETED_DATA64,
    });
    likes.push({ pending, identifier });
  }
  const reactions: RevBatch['reactions'] = [];
  for (const pending of actions.reactions) {
    const built = await buildRevReplyResource({
      userName,
      identifierOperations,
      rev: { name: pending.revName, identifier: pending.revIdentifier },
      text: pending.emoji,
      now: pending.at,
    });
    const identifier =
      reactionIdentifiers.get(pending.id) ?? built.reply.identifier;
    reactionIdentifiers.set(pending.id, identifier);
    resources.push({ ...built.resource, identifier });
    reactions.push({ pending, reply: { ...built.reply, identifier } });
  }
  return { userName, resources, likes, reactions };
}

function withTimeout<T>(work: Promise<T>, ms: number, message: string) {
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([work, timeout]).finally(() =>
    window.clearTimeout(timer)
  );
}

/** Sends everything in one request: one approval in Hub. */
export async function publishRevBatch(
  batch: RevBatch,
  identifierOperations: Operations
): Promise<void> {
  if (!batch.resources.length) return;
  await withTimeout(
    qortalRequest({
      action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
      resources: batch.resources,
    }),
    REV_BATCH_TIMEOUT_MS,
    'No answer from Qortal. Try again.'
  );
  for (const { pending, identifier } of batch.likes) {
    invalidateQdnResource({
      name: batch.userName,
      service: 'DOCUMENT',
      identifier,
    });
    invalidateQdnSearchesForIdentifier(identifier);
    invalidateLikeSnapshot(pending.revIdentifier);
  }
  const revs = new Set(
    batch.reactions.map(({ pending }) => pending.revIdentifier)
  );
  await Promise.all(
    [...revs].map((revIdentifier) =>
      forgetRevReplySearch(identifierOperations, revIdentifier)
    )
  );
}
