import type { Notification } from '../state/global/notifications';
import { rememberedHttpSearch } from './qdnResourceSearch';
import {
  formatSuperLikeQort,
  parseSuperLikeRow,
  searchSuperLikeRows,
  superLikeAuthorMarker,
  superLikePrefix,
  verifySuperLikes,
  type HashFn,
  type SuperLikeRecord,
} from './superLikes';

const SUPER_LIKE_NOTIFICATION_SCAN = 20;

export function superLikeNotificationMessage(
  record: Pick<SuperLikeRecord, 'emoji' | 'amount'>,
  reply: boolean
): string {
  const qort =
    record.amount != null
      ? ` · ${formatSuperLikeQort(record.amount)} QORT`
      : '';
  return `SuperLiked your ${reply ? 'reply' : 'post'} ${record.emoji}${qort}`;
}

/**
 * SuperLikes on any of your posts, newest first: one search for the author
 * marker every SuperLike carries, then the payments checked on chain. Each
 * SuperLike is its own notification, since each one carries QORT and a
 * message. The search is kept as long as other searches are, and payments
 * once found, so a refresh within that time asks the node nothing.
 */
export async function loadSuperLikeNotifications(options: {
  userName: string;
  /** Replies' identifiers start with this, for "your reply". */
  replyPrefix?: string;
  hash: HashFn;
  /** Search again even if the last answer is still kept. */
  fresh?: boolean;
}): Promise<Notification[]> {
  const userName = options.userName.trim();
  if (!userName) return [];
  const [prefix, nameHash] = await Promise.all([
    superLikePrefix(options.hash),
    options.hash(userName),
  ]);
  if (!prefix || !nameHash) return [];

  const params = {
    identifier: prefix,
    description: superLikeAuthorMarker(nameHash),
    // Off: with it, Core matches the description from its start too. The
    // identifier is then matched anywhere, so rows are checked below.
    prefix: 'false',
    limit: String(SUPER_LIKE_NOTIFICATION_SCAN),
  };
  const rows = await rememberedHttpSearch(
    `superlikes:${new URLSearchParams(params).toString()}`,
    () => searchSuperLikeRows(params),
    options.fresh
  );
  const key = userName.toLowerCase();
  const mine = rows
    .filter((row) => row?.identifier?.startsWith(prefix))
    .map(parseSuperLikeRow)
    .filter(
      (record): record is SuperLikeRecord =>
        Boolean(record) && record!.author.toLowerCase() === key
    );
  const verified = await verifySuperLikes(mine);

  return verified.map((record) => {
    const reply = Boolean(
      options.replyPrefix && record.postId.startsWith(options.replyPrefix)
    );
    return {
      id: `superlike-${record.identifier}`,
      type: 'superlike',
      userName: record.name,
      message: superLikeNotificationMessage(record, reply),
      timestamp: record.created,
      unread: true,
      postId: record.postId,
      postName: record.author,
      emoji: record.emoji,
      amount: record.amount,
      superLikeIdentifier: record.identifier,
    } satisfies Notification;
  });
}

/** `/superlike/<name>/<identifier>`, from a SuperLike alert, out of a path. */
export function parseSuperLikeLinkPath(
  pathname: string
): { name: string; identifier: string } | null {
  const match = pathname.match(/^\/superlike\/([^/]+)\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    const name = decodeURIComponent(match[1]).trim();
    const identifier = decodeURIComponent(match[2]).trim();
    return name && identifier ? { name, identifier } : null;
  } catch {
    return null;
  }
}
