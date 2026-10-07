import type { Notification } from '../state/global/notifications';
import {
  notificationTimeMs,
  notificationWasSeen,
  type SeenNotificationMap,
} from './notificationTimestamp';

/** Phone layout, where the side bar replaces the left panel. */
export function isPhoneWidth(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 1000px)').matches
  );
}

/** Older notifications never light the bell, even if they were never opened. */
const BELL_WINDOW_MS = 48 * 60 * 60 * 1000;

/** Newest notification time in milliseconds, or 0 for an empty list. */
export function newestNotificationTime(
  notifications: Array<Pick<Notification, 'timestamp'>>
): number {
  return notifications.reduce(
    (newest, notification) =>
      Math.max(newest, notificationTimeMs(notification.timestamp)),
    0
  );
}

/**
 * The bell lights for a notification newer than the last visit to the list,
 * unless it was already seen in a preview or as a post on screen.
 */
export function hasUnreadNotifications(
  notifications: Array<Pick<Notification, 'id' | 'timestamp' | 'unread'>>,
  lastViewed: number,
  seen: SeenNotificationMap,
  now = Date.now()
): boolean {
  if (newestNotificationTime(notifications) < now - BELL_WINDOW_MS) {
    return false;
  }
  return notifications.some(
    (notification) =>
      notificationTimeMs(notification.timestamp) > lastViewed &&
      !notificationWasSeen(notification, seen)
  );
}
