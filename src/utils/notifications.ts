import type { Notification } from '../state/global/notifications';

export const NOTIFICATION_PREVIEW_LIMIT = 40;

export type NotificationTarget =
  | { type: 'user'; userName: string }
  | { type: 'post'; postId: string; postName: string };

export function formatNotificationTimestamp(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const weeks = Math.floor(days / 7);

  if (weeks > 0) return `${weeks}w`;
  if (days > 0) return `${days}d`;
  if (hours > 0) return `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return 'now';
}

export function sortNotificationsNewestFirst(
  notifications: Notification[]
): Notification[] {
  return [...notifications].sort((a, b) => b.timestamp - a.timestamp);
}

export function previewNotifications(
  notifications: Notification[],
  limit = NOTIFICATION_PREVIEW_LIMIT
): Notification[] {
  return sortNotificationsNewestFirst(notifications).slice(0, limit);
}

export function markNotificationRead(
  notifications: Notification[],
  id: string
): Notification[] {
  return notifications.map((notification) =>
    notification.id === id ? { ...notification, unread: false } : notification
  );
}

export function resolveNotificationTarget(
  notification: Notification
): NotificationTarget | null {
  if (notification.type === 'follower') {
    return { type: 'user', userName: notification.userName };
  }
  if (notification.postId && notification.postName) {
    return {
      type: 'post',
      postId: notification.postId,
      postName: notification.postName,
    };
  }
  return null;
}
