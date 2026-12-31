import { useEffect, useState } from 'react';
import type { Notification } from '../state/global/notifications';
import {
  notificationWasSeen,
  readSeenNotifications,
  type SeenNotificationMap,
} from '../utils/notificationTimestamp';

export function useSeenNotifications(userName: string | null | undefined) {
  const [seen, setSeen] = useState<SeenNotificationMap>(() =>
    userName ? readSeenNotifications(userName) : {}
  );

  useEffect(() => {
    setSeen(userName ? readSeenNotifications(userName) : {});
  }, [userName]);

  return seen;
}

export function notificationIsFresh(
  notification: Pick<Notification, 'id' | 'timestamp' | 'unread'>,
  seen: SeenNotificationMap
) {
  return !notificationWasSeen(notification, seen);
}
