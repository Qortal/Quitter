import { useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { useGlobal } from 'qapp-core';
import { notificationsAtom, type Notification } from '../state/global/notifications';
import { rememberSeenNotifications } from '../utils/notificationTimestamp';
import {
  markNotificationRead,
  resolveNotificationTarget,
} from '../utils/notifications';

/**
 * Some tests render the notification lists without a router. A mounted list
 * never gains or loses its router, so the hooks keep the same order.
 */
function useNavigateIfRouted() {
  const routed = useInRouterContext();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return routed ? useNavigate() : null;
}

export function useOpenNotification(
  onUserClick?: (userName: string) => void,
  onPostClick?: (postId: string, postName: string) => void
) {
  const { auth } = useGlobal();
  const setNotifications = useSetAtom(notificationsAtom);
  const navigate = useNavigateIfRouted();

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
      // The same route a shared Rev link opens: the Rev plays over Home.
      if (target?.type === 'rev') {
        const path = `/rev/${encodeURIComponent(target.name)}/${encodeURIComponent(target.identifier)}`;
        navigate?.(target.replies ? `${path}?replies=1` : path);
      }
      if (target?.type === 'rev-reply') {
        navigate?.(
          `/rev-reply/${encodeURIComponent(target.name)}/${encodeURIComponent(target.identifier)}`
        );
      }
    },
    [auth?.name, navigate, onPostClick, onUserClick, setNotifications]
  );
}
