import { useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { notificationsAtom, type Notification } from '../state/global/notifications';
import {
  markNotificationRead,
  resolveNotificationTarget,
} from '../utils/notifications';

export function useOpenNotification(
  onUserClick?: (userName: string) => void,
  onPostClick?: (postId: string, postName: string) => void
) {
  const setNotifications = useSetAtom(notificationsAtom);

  return useCallback(
    (notification: Notification) => {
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
    [onPostClick, onUserClick, setNotifications]
  );
}
