import { useEffect, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  hasUnreadNotificationsAtom,
  visibleNotificationsAtom,
} from '../state/global/notifications';
import { revPendingCountAtom } from '../state/global/revPending';
import {
  hasUnreadNotifications,
  newestNotificationTime,
} from '../utils/notificationBell';
import {
  getLastViewedTimestamp,
  readSeenNotifications,
  setLastViewedNotificationsTimestamp,
  subscribeSeenNotifications,
} from '../utils/notificationTimestamp';

/**
 * Keeps the bell dot in step with the notification list.
 * While the list is open, everything in it counts as viewed, including
 * notifications that arrive while it is on screen. Rev likes waiting for
 * approval keep the dot on until they are saved or discarded.
 */
export function useUnreadNotificationDot(viewingList: boolean) {
  const { auth } = useGlobal();
  const userName = auth?.name;
  const notifications = useAtomValue(visibleNotificationsAtom);
  const setHasUnread = useSetAtom(hasUnreadNotificationsAtom);
  const revLikesWaiting = useAtomValue(revPendingCountAtom) > 0;
  const [seenVersion, setSeenVersion] = useState(0);

  useEffect(
    () => subscribeSeenNotifications(() => setSeenVersion((v) => v + 1)),
    []
  );

  useEffect(() => {
    if (!userName) {
      setHasUnread(false);
      return;
    }
    if (viewingList) {
      setLastViewedNotificationsTimestamp(
        userName,
        newestNotificationTime(notifications)
      );
      setHasUnread(false);
      return;
    }
    setHasUnread(
      revLikesWaiting ||
        hasUnreadNotifications(
          notifications,
          getLastViewedTimestamp(userName),
          readSeenNotifications(userName)
        )
    );
  }, [
    notifications,
    revLikesWaiting,
    seenVersion,
    setHasUnread,
    userName,
    viewingList,
  ]);
}
