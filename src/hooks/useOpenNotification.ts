import { useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import { notificationsAtom, type Notification } from '../state/global/notifications';
import { rememberSeenNotifications } from '../utils/notificationTimestamp';
import {
  markNotificationRead,
  resolveNotificationTarget,
} from '../utils/notifications';

export function useOpenNotification(
  onUserClick?: (userName: string) => void,
  onPostClick?: (postId: string, postName: string) => void
) {
  const { auth } = useGlobal();
  const setNotifications = useSetAtom(notificationsAtom);

  return useCallback(
    (notification: Notification) => {
      if (auth?.name) {
        rememberSeenNotifications(auth.name, [
          { id: notification.id, timestamp: notification.timestamp },
        ]);
      }
      setNotifications((prev) => markNotificationRead(prev, notification.id));
      const target = resolveNotificationTarget(notification);
      if (target?.type === 'user') {
        onUserClick?.(target.userName);
        return;
      }
      if (target?.type === 'post') {
        onPostClick?.(target.postId, target.postName);
      }
    },
    [auth?.name, onPostClick, onUserClick, setNotifications]
  );
}
