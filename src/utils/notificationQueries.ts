import type { QdnSearchParams } from './qdnResourceSearch';

/**
 * Same description markers Hub uses for Quitter alerts.
 * A reply or mention from someone you do not follow still notifies you there.
 */
export function mentionNotificationSearch(
  postPrefix: string,
  hashedName: string
): QdnSearchParams {
  return {
    service: 'DOCUMENT',
    identifier: postPrefix,
    prefix: true,
    description: encodeURIComponent(`~@${hashedName}~`),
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
    prefix: true,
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
    prefix: true,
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
    prefix: true,
    description: encodeURIComponent(`~rply${hashedName}~`),
    limit: 20,
    reverse: true,
    mode: 'ALL',
  };
}

export function followedPostNotificationSearch(
  postPrefix: string,
  names: string[]
): QdnSearchParams {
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
