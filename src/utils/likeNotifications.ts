import { mapPool } from '../hooks/replyThread';
import { collectReactionUsers } from '../hooks/reactionUsers';
import type { Notification } from '../state/global/notifications';
import type { QdnSearchParams } from './qdnResourceSearch';

const LIKE_POST_SCAN = 10;
const LIKE_REPLY_SCAN = 6;

type ListedResource = {
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number;
};

type SearchResources = (params: QdnSearchParams) => Promise<ListedResource[]>;

export async function loadLikeNotifications(options: {
  userName: string;
  postPrefix: string;
  replyPrefix: string;
  search: SearchResources;
  hash: (value: string) => Promise<string | null | undefined>;
}): Promise<Notification[]> {
  const userName = options.userName.trim();
  if (!userName) return [];

  const [posts, replies] = await Promise.all([
    options.postPrefix
      ? options.search({
          service: 'DOCUMENT',
          identifier: options.postPrefix,
          name: userName,
          exactMatchNames: true,
          prefix: true,
          limit: LIKE_POST_SCAN,
          reverse: true,
        })
      : Promise.resolve([]),
    options.replyPrefix
      ? options.search({
          service: 'DOCUMENT',
          identifier: options.replyPrefix,
          name: userName,
          exactMatchNames: true,
          prefix: true,
          limit: LIKE_REPLY_SCAN,
          reverse: true,
        })
      : Promise.resolve([]),
  ]);

  const likeHash = await options.hash('like');
  if (!likeHash) return [];

  const targets = dedupeTargets([
    ...posts.map((resource) => ({ resource, reply: false })),
    ...replies.map((resource) => ({ resource, reply: true })),
  ]);

  const notifications = await mapPool(targets, 4, async (target) => {
    try {
      return await likeNotificationForPost(target, likeHash, userName, options);
    } catch (error) {
      console.error('Error fetching likes for notification:', error);
      return null;
    }
  });

  return notifications.filter((notification): notification is Notification =>
    Boolean(notification)
  );
}

function dedupeTargets(
  targets: Array<{ resource: ListedResource; reply: boolean }>
): Array<{ resource: ListedResource; reply: boolean }> {
  const seen = new Set<string>();
  const unique: Array<{ resource: ListedResource; reply: boolean }> = [];
  for (const target of targets) {
    const identifier = target.resource.identifier?.trim();
    if (!identifier || seen.has(identifier)) continue;
    seen.add(identifier);
    unique.push(target);
  }
  return unique;
}

async function likeNotificationForPost(
  target: { resource: ListedResource; reply: boolean },
  likeHash: string,
  userName: string,
  options: {
    search: SearchResources;
    hash: (value: string) => Promise<string | null | undefined>;
  }
): Promise<Notification | null> {
  const postId = target.resource.identifier?.trim();
  const postName = target.resource.name?.trim() || userName;
  if (!postId) return null;

  const postHash = await options.hash(postId);
  if (!postHash) return null;

  // The very search a post's card makes (useLikes), so a post already on
  // screen, or in the feed's batch of counts (feedCounts), costs no request.
  const likes = await options.search({
    identifier: likeHash + postHash,
    service: 'DOCUMENT',
    limit: 0,
    mode: 'LATEST',
  });
  const likers = collectReactionUsers(likes).filter(
    (liker) => liker.userName.trim().toLowerCase() !== userName.toLowerCase()
  );
  if (likers.length === 0) return null;

  return {
    id: `like-${postId}`,
    type: 'like',
    userName: likers[0].userName,
    actorNames: likers.map((liker) => liker.userName),
    message: target.reply ? 'liked your reply' : 'liked your recent post',
    timestamp: likers[0].timestamp || target.resource.updated || target.resource.created || 0,
    unread: true,
    postId,
    postName,
  };
}
