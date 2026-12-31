import { useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  notificationsAtom,
  visibleNotificationsAtom,
} from '../state/global/notifications';
import {
  rememberSeenNotifications,
  type SeenNotificationMap,
} from '../utils/notificationTimestamp';
import { markNotificationsRead } from '../utils/notifications';
import { notificationIsFresh } from './useSeenNotifications';

/**
 * Marks every notification the viewer can see as read, whichever filter is on
 * and also those past the end of the panel. Ones Settings hides are left as
 * they were, so they are still new if they are shown again.
 */
export function useMarkAllNotificationsRead(seen: SeenNotificationMap) {
  const { auth } = useGlobal();
  const userName = auth?.name;
  const notifications = useAtomValue(visibleNotificationsAtom);
  const setNotifications = useSetAtom(notificationsAtom);
  const hasUnread = notifications.some((notification) =>
    notificationIsFresh(notification, seen)
  );

  const markAllRead = useCallback(() => {
    if (userName) {
      rememberSeenNotifications(
        userName,
        notifications.map(({ id, timestamp }) => ({ id, timestamp }))
      );
    }
    const ids = new Set(notifications.map(({ id }) => id));
    setNotifications((prev) => markNotificationsRead(prev, ids));
  }, [notifications, setNotifications, userName]);

  return { hasUnread, markAllRead };
}
