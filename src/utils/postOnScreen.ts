import type { Notification } from '../state/global/notifications';

/** Notifications whose post is the new post itself, so a feed or thread can show it. */
const NEW_POST_TYPES: ReadonlySet<Notification['type']> = new Set([
  'post',
  'reply',
  'mention',
]);

/** A card counts as seen once this much of it (or half a short card) is in view. */
const MIN_VISIBLE_PX = 80;

export function isPostOnScreen(postId: string): boolean {
  if (typeof document === 'undefined' || !postId) return false;
  const viewportHeight =
    window.innerHeight || document.documentElement.clientHeight;
  const viewportWidth =
    window.innerWidth || document.documentElement.clientWidth;
  // Only this post's cards: the check runs often while a notification shows.
  const quoted = postId.replace(/["\\]/g, '\\$&');
  const cards = document.querySelectorAll<HTMLElement>(
    `[data-torq-post-id="${quoted}"]`
  );
  for (const card of cards) {
    const rect = card.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (rect.right <= 0 || rect.left >= viewportWidth) continue;
    const visible =
      Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
    if (visible >= Math.min(MIN_VISIBLE_PX, rect.height / 2)) return true;
  }
  return false;
}

/** The post this notification announces, when it can appear on screen by itself. */
export function notificationNewPostId(
  notification: Pick<Notification, 'type' | 'postId'>
): string | null {
  if (!NEW_POST_TYPES.has(notification.type)) return null;
  return notification.postId || null;
}

export function notificationPostOnScreen(
  notification: Pick<Notification, 'type' | 'postId'>
): boolean {
  const postId = notificationNewPostId(notification);
  return Boolean(postId && isPostOnScreen(postId));
}
