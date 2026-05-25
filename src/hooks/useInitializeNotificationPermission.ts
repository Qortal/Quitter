import { useEffect } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  notificationPermissionAtom,
  declinedNotificationPermissionAtom,
  hubNotificationSupportedAtom,
} from '../state/global/notifications';

declare const qortalRequest: (params: any) => Promise<any>;

/**
 * Checks SHOW_ACTIONS once on mount to set hubNotificationSupportedAtom.
 * Then, when the user is authenticated, auto-prompts for NOTIFICATION_PERMISSION
 * unless they have already declined (persisted by address in localStorage).
 * On accept, clears the address from declinedMap in case it was set previously.
 */
export const useInitializeNotificationPermission = () => {
  const { auth } = useGlobal();
  const setNotificationPermission = useSetAtom(notificationPermissionAtom);
  const setHubNotificationSupported = useSetAtom(hubNotificationSupportedAtom);
  const [declinedMap, setDeclinedMap] = useAtom(declinedNotificationPermissionAtom);

  // Check once on mount whether the client supports NOTIFICATION_PERMISSION
  useEffect(() => {
    const checkSupport = async () => {
      try {
        const actions: string[] = await qortalRequest({ action: 'SHOW_ACTIONS' });
        if (Array.isArray(actions) && actions.includes('NOTIFICATION_PERMISSION')) {
          setHubNotificationSupported(true);
        }
      } catch {
        // Client doesn't support SHOW_ACTIONS — treat as unsupported
      }
    };
    checkSupport();
  }, [setHubNotificationSupported]);

  useEffect(() => {
    const address = auth?.address;
    if (!address) return;

    // Already declined — skip the auto-prompt, let the sidebar button handle it
    if (declinedMap[address]) return;

    const executeNotificationPermission = async () => {
      let supported = false;
      try {
        const actions: string[] = await qortalRequest({ action: 'SHOW_ACTIONS' });
        supported = Array.isArray(actions) && actions.includes('NOTIFICATION_PERMISSION');
        setHubNotificationSupported(supported);
      } catch {
        // Not supported
      }

      if (!supported) return;

      try {
        const result = await qortalRequest({ action: 'NOTIFICATION_PERMISSION' });
        if (result) {
          setNotificationPermission(true);
          setDeclinedMap((prev) => {
            const next = { ...prev };
            delete next[address];
            return next;
          });
        }
      } catch (error) {
        // Declined — persist so we never auto-prompt again
        setDeclinedMap((prev) => ({ ...prev, [address]: true }));
        console.error('Notification permission declined or errored:', error);
      }
    };

    executeNotificationPermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.address]);
};
