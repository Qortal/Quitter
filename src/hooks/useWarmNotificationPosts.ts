import { useEffect, useRef } from 'react';
import type { Notification } from '../state/global/notifications';
import { prefetchNotificationPosts } from '../utils/notificationPosts';
import { afterStartup, whenIdle } from '../utils/startupSettled';
import { useCachedFetchPublish } from './useCachedFetchPublish';
import { NOTIFICATION_PREFETCH_LIMIT } from './useNotifications';

/**
 * While a list of notifications is open, the posts its newest ones lead to
 * are fetched ahead of a click. A post fetched before isn't fetched again.
 */
export function useWarmNotificationPosts(notifications: Notification[]) {
  const fetchPublish = useCachedFetchPublish();
  const newest = notifications.slice(0, NOTIFICATION_PREFETCH_LIMIT);
  const newestRef = useRef(newest);
  newestRef.current = newest;
  const signature = newest.map((notification) => notification.id).join('\n');

  useEffect(() => {
    if (!signature) return;
    let cancelIdle: (() => void) | null = null;
    const cancelStart = afterStartup(() => {
      cancelIdle = whenIdle(() => {
        void prefetchNotificationPosts(newestRef.current, fetchPublish);
      });
    });
    return () => {
      cancelStart();
      cancelIdle?.();
    };
  }, [fetchPublish, signature]);
}
