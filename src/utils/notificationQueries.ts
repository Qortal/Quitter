import {
  accountMentionTail,
  personMentionMarker,
  superLikeMentionMarker,
} from './mentionMarkers';
import type { QdnSearchParams } from './qdnResourceSearch';

/**
 * Same description markers Hub uses for Quitter alerts.
 * A reply or mention from someone you do not follow still notifies you there.
 *
 * No `prefix`, here or in the other searches that filter the description:
 * with it, Core matches the description from its start too, and a mark can
 * sit anywhere in it. Without it the identifier is matched anywhere, so the
 * notification list keeps only the rows that start with it.
 */
export function mentionNotificationSearch(
  postPrefix: string,
  hashedName: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: postPrefix,
    description: encodeURIComponent(`~@${hashedName}~`),
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

/**
 * Replies that mention you, by the same mark as a post's. The metadata holds
 * the description, which says whether the reply is to your post too.
 */
export function replyMentionNotificationSearch(
  replyPrefix: string,
  hashedName: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: replyPrefix,
    description: encodeURIComponent(personMentionMarker(hashedName)),
    includeMetadata: true,
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

/**
 * A reply to your post that also mentions you. Replies used to mark the
 * person they answer as mentioned; "replied to your post" already tells them.
 */
export function isReplyToYou(
  description: unknown,
  hashedName: string
): boolean {
  return (
    typeof description === 'string' &&
    description.includes(`~rply${hashedName}~`)
  );
}

/** A SuperLike's message is a reply, with its own mark for who it mentions. */
export function superLikeMentionNotificationSearch(
  replyPrefix: string,
  hashedName: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: replyPrefix,
    description: encodeURIComponent(superLikeMentionMarker(hashedName)),
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

/**
 * Posts and replies that open a Q-App or website your account publishes.
 * Both marks end alike, so one search finds them; the metadata holds the
 * description that says which.
 */
export function accountMentionNotificationSearch(
  torqPrefix: string,
  hashedAddress: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: torqPrefix,
    description: encodeURIComponent(accountMentionTail(hashedAddress)),
    includeMetadata: true,
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

/** A Rev's description carries the same `~@hash~` marker as a post's. */
export function revMentionNotificationSearch(
  revPrefix: string,
  hashedName: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: revPrefix,
    description: encodeURIComponent(`~@${hashedName}~`),
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

/**
 * Replies to your Revs carry the same `~rply` marker as replies to your
 * posts. The metadata holds the description that names the Rev.
 */
export function revReplyNotificationSearch(
  revReplyPrefix: string,
  hashedName: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: revReplyPrefix,
    description: encodeURIComponent(`~rply${hashedName}~`),
    includeMetadata: true,
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

/** A reply you wrote on your own post is not a notification. */
export function isOwnReply(
  authorName: string | undefined,
  viewerName: string | undefined
): boolean {
  return Boolean(authorName && viewerName && authorName === viewerName);
}

export function replyNotificationSearch(
  replyPrefix: string,
  hashedName: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: replyPrefix,
    description: encodeURIComponent(`~rply${hashedName}~`),
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

export function followedPostNotificationSearch(
  postPrefix: string,
  names: string[]
): QdnSearchParams & { service: 'DOCUMENT' } {
  return {
    service: 'DOCUMENT',
    identifier: postPrefix,
    names,
    exactMatchNames: true,
    prefix: true,
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}
