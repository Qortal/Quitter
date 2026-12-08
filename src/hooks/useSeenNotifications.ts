import { useEffect, useRef, useState } from 'react';
import type { Notification } from '../state/global/notifications';
import {
  notificationWasSeen,
  readSeenNotifications,
  rememberSeenNotifications,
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

/** Remember notifications that were actually on screen, even if the app is closed. */
export function useMarkNotificationsPreviewed(
  userName: string | null | undefined,
  notifications: Array<Pick<Notification, 'id' | 'timestamp'>>
) {
  const previewedRef = useRef(new Map<string, number>());
  const userNameRef = useRef(userName);
  const notificationsRef = useRef(notifications);
  userNameRef.current = userName;
  notificationsRef.current = notifications;
  const signature = notifications
    .map((notification) => `${notification.id}:${notification.timestamp}`)
    .join('\n');

  const flush = () => {
    const name = userNameRef.current;
    if (!name || previewedRef.current.size === 0) return;
    rememberSeenNotifications(
      name,
      Array.from(previewedRef.current, ([id, timestamp]) => ({
        id,
        timestamp,
      }))
    );
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    for (const notification of notificationsRef.current) {
      previewedRef.current.set(notification.id, notification.timestamp);
    }
    if (previewedRef.current.size === 0) return;
    const timer = window.setTimeout(() => flushRef.current(), 500);
    return () => window.clearTimeout(timer);
  }, [signature]);

  useEffect(() => {
    const started = performance.now();
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushRef.current();
    };
    const onPageHide = () => flushRef.current();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      // Strict Mode remounts immediately. A real close happens later.
      if (performance.now() - started < 80) return;
      flushRef.current();
    };
  }, []);
}
