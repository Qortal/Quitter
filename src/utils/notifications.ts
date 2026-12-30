import type { Notification } from '../state/global/notifications';
import { isHiddenUser } from './contentFilters';

export const NOTIFICATION_PREVIEW_LIMIT = 40;

export type NotificationTarget =
  | { type: 'user'; userName: string }
  | { type: 'post'; postId: string; postName: string }
  | {
      type: 'rev';
      name: string;
      identifier: string;
      /** Open the Rev with its replies showing. */
      replies?: boolean;
    }
  /** A Rev reply: its Rev opens with the replies showing. */
  | { type: 'rev-reply'; name: string; identifier: string };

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

/**
 * What Settings lets through. A Rev from someone you hid stays out, so their
 * mention of you in one does too; their replies under your Revs still show.
 * With Revs off, no Rev notification shows. With posts from people you follow
 * hidden, only their new posts go: their replies and mentions stay.
 */
export function notificationsToShow(
  notifications: Notification[],
  hiddenUsers: string[],
  revsHidden: boolean,
  followedPostsHidden = false
): Notification[] {
  if (!revsHidden && !hiddenUsers.length && !followedPostsHidden) {
    return notifications;
  }
  return notifications.filter((notification) => {
    if (notification.type === 'post') return !followedPostsHidden;
    if (notification.type === 'rev-reply') return !revsHidden;
    if (notification.type !== 'rev-mention') return true;
    return !revsHidden && !isHiddenUser(notification.userName, hiddenUsers);
  });
}

export function previewNotifications(
  notifications: Notification[],
  limit = NOTIFICATION_PREVIEW_LIMIT
): Notification[] {
  return sortNotificationsNewestFirst(notifications).slice(0, limit);
}

/** True when a refresh brought back exactly the list already shown. */
export function sameNotifications(
  previous: Notification[],
  next: Notification[]
): boolean {
  if (previous === next) return true;
  if (previous.length !== next.length) return false;
  return previous.every((item, index) => {
    const other = next[index];
    return (
      item.id === other.id &&
      item.timestamp === other.timestamp &&
      item.unread === other.unread &&
      item.userName === other.userName &&
      item.message === other.message &&
      (item.actorNames || []).join('\n') === (other.actorNames || []).join('\n')
    );
  });
}

export function markNotificationRead(
  notifications: Notification[],
  id: string
): Notification[] {
  return notifications.map((notification) =>
    notification.id === id ? { ...notification, unread: false } : notification
  );
}

export function markNotificationsRead(
  notifications: Notification[],
  ids: ReadonlySet<string>
): Notification[] {
  return notifications.map((notification) =>
    notification.unread && ids.has(notification.id)
      ? { ...notification, unread: false }
      : notification
  );
}

export type NotificationTextPart = {
  text: string;
  bold?: boolean;
};

const LIKE_NAMES_SHOWN = 3;

function likeNames(notification: Notification): string[] {
  if (notification.actorNames && notification.actorNames.length > 0) {
    return notification.actorNames;
  }
  return notification.userName ? [notification.userName] : [];
}

export function likeNotificationParts(
  names: string[],
  action = 'liked your recent post'
): NotificationTextPart[] {
  const shown = names.slice(0, LIKE_NAMES_SHOWN);
  const extra = names.length - shown.length;
  const parts: NotificationTextPart[] = [];

  shown.forEach((name, index) => {
    const lastShown = index === shown.length - 1;
    if (index > 0) {
      const join =
        lastShown && extra === 0
          ? shown.length === 2
            ? ' and '
            : ', and '
          : ', ';
      parts.push({ text: join });
    }
    parts.push({ text: `@${name}`, bold: true });
  });

  if (extra > 0) {
    parts.push({ text: ', and ' });
    parts.push({
      text: extra === 1 ? '1 more' : `${extra} more`,
      bold: true,
    });
  }

  parts.push({ text: ` ${action}` });
  return parts;
}

export function notificationTextParts(
  notification: Notification
): NotificationTextPart[] {
  if (notification.type === 'like') {
    return likeNotificationParts(likeNames(notification), notification.message);
  }
  return [
    { text: `@${notification.userName}`, bold: true },
    { text: ` ${notification.message}` },
  ];
}

function hasNewLikeActor(previous: Notification, next: Notification): boolean {
  const before = new Set(
    likeNames(previous).map((name) => name.trim().toLowerCase())
  );
  return likeNames(next).some(
    (name) => name.trim() && !before.has(name.trim().toLowerCase())
  );
}

export function withPreservedReadState(
  previous: Notification | undefined,
  next: Notification
): Notification {
  if (!previous || previous.unread) return next;
  if (next.type === 'like' && hasNewLikeActor(previous, next)) {
    return { ...next, unread: true };
  }
  return { ...next, unread: false };
}

export function resolveNotificationTarget(
  notification: Notification
): NotificationTarget | null {
  if (notification.type === 'follower' || notification.type === 'unfollow') {
    return { type: 'user', userName: notification.userName };
  }
  // A SuperLike sent to a Rev opens the Rev.
  if (
    notification.type === 'superlike' &&
    notification.revName &&
    notification.revIdentifier
  ) {
    return {
      type: 'rev',
      name: notification.revName,
      identifier: notification.revIdentifier,
    };
  }
  if (
    notification.type === 'rev-mention' ||
    notification.type === 'rev-reply'
  ) {
    const { replyName, replyIdentifier, revName, revIdentifier } = notification;
    if (replyName && replyIdentifier) {
      return {
        type: 'rev-reply',
        name: replyName,
        identifier: replyIdentifier,
      };
    }
    if (!revName || !revIdentifier) return null;
    return notification.type === 'rev-reply'
      ? { type: 'rev', name: revName, identifier: revIdentifier, replies: true }
      : { type: 'rev', name: revName, identifier: revIdentifier };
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
