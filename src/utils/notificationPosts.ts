import { mapPool } from '../hooks/replyThread';
import {
  peekReplyAncestry,
  walkReplyAncestry,
  type AncestryNode,
} from './replyAncestry';

type NotificationTarget = {
  type?: string;
  postId?: string;
  postName?: string;
};

type FetchPublish = Parameters<typeof walkReplyAncestry>[1];

export async function prefetchNotificationPosts(
  notifications: NotificationTarget[],
  fetchPublish: FetchPublish
): Promise<void> {
  const seen = new Set<string>();
  const targets: AncestryNode[] = [];

  for (const notification of notifications) {
    if (notification.type === 'follower' || notification.type === 'unfollow') continue;
    const name = notification.postName?.trim();
    const identifier = notification.postId?.trim();
    if (!name || !identifier) continue;
    const key = `${name}::${identifier}`;
    if (seen.has(key) || peekReplyAncestry(name, identifier)) continue;
    seen.add(key);
    targets.push({ name, identifier });
  }

  await mapPool(targets, 4, (target) =>
    walkReplyAncestry(target, fetchPublish).catch((error) => {
      console.error('Error prefetching notification post:', error);
      return null;
    })
  );
}
