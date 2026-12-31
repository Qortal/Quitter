import { useEffect, useRef } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  notificationPermissionAtom,
  declinedNotificationPermissionAtom,
  hubNotificationSupportedAtom,
} from '../state/global/notifications';
import { nextHubNotificationState } from '../utils/hubNotificationPermission';

declare const qortalRequest: (params: any) => Promise<any>;

async function readHubNotificationPermission(): Promise<{
  supported: boolean;
  hasPermission: boolean | null;
}> {
  try {
    const actions: string[] = await qortalRequest({ action: 'SHOW_ACTIONS' });
    const list = Array.isArray(actions) ? actions : [];
    const supported = list.includes('NOTIFICATION_PERMISSION');
    if (!supported || !list.includes('NOTIFICATION_HAS_PERMISSION')) {
      return { supported, hasPermission: null };
    }
    const has = await qortalRequest({ action: 'NOTIFICATION_HAS_PERMISSION' });
    return { supported, hasPermission: has === true };
  } catch {
    return { supported: false, hasPermission: null };
  }
}

/**
 * Reads Hub's saved notification permission before showing the Discover card.
 * A previous decline does not override a permission that is already on.
 * Coming back to Torq reads the permission again, so a settings change is picked up.
 */
export const useInitializeNotificationPermission = () => {
  const { auth } = useGlobal();
  const setNotificationPermission = useSetAtom(notificationPermissionAtom);
  const setHubNotificationSupported = useSetAtom(hubNotificationSupportedAtom);
  const [declinedMap, setDeclinedMap] = useAtom(declinedNotificationPermissionAtom);
  const declinedRef = useRef(declinedMap);
  declinedRef.current = declinedMap;

  useEffect(() => {
    const address = auth?.address;
    if (!address) return;
    let cancelled = false;

    const sync = async (allowPrompt: boolean) => {
      const { supported, hasPermission } = await readHubNotificationPermission();
      if (cancelled) return;
      setHubNotificationSupported(supported);
      const next = nextHubNotificationState({
        hasPermission,
        declined: Boolean(declinedRef.current[address]),
        allowPrompt,
      });
      if (next.granted === true) {
        // Hub saves the permission, but NOTIFICATION_ADD also needs this
        // session's grant, which only NOTIFICATION_PERMISSION gives. With the
        // permission saved, Hub grants it without asking again.
        try {
          await qortalRequest({ action: 'NOTIFICATION_PERMISSION' });
        } catch (error) {
          // Not a decline, so nothing is saved; coming back to Torq retries.
          if (!cancelled) {
            console.error('Could not resume notification permission:', error);
          }
          return;
        }
        if (cancelled) return;
        setNotificationPermission(true);
        setDeclinedMap((prev) => {
          if (!prev[address]) return prev;
          const copy = { ...prev };
          delete copy[address];
          return copy;
        });
        return;
      }
      if (next.granted !== null) setNotificationPermission(next.granted);
      if (!next.prompt || !supported) return;

      try {
        const result = await qortalRequest({ action: 'NOTIFICATION_PERMISSION' });
        if (cancelled) return;
        if (result) {
          setNotificationPermission(true);
          setDeclinedMap((prev) => {
            const copy = { ...prev };
            delete copy[address];
            return copy;
          });
        } else {
          setNotificationPermission(false);
        }
      } catch (error) {
        if (cancelled) return;
        setNotificationPermission(false);
        setDeclinedMap((prev) => ({ ...prev, [address]: true }));
        console.error('Notification permission declined or errored:', error);
      }
    };

    void sync(true);
    const onVisible = () => {
      if (document.hidden) return;
      void sync(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [auth?.address, setDeclinedMap, setHubNotificationSupported, setNotificationPermission]);
};
