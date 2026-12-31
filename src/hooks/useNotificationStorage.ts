import { useEffect, useRef } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { showError, useGlobal } from 'qapp-core';
import { recordError } from '../utils/errorLog';
import {
  notificationPrefsLoadedForAtom,
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
  shownNotificationIdsAtom,
} from '../state/global/notifications';
import {
  loadShownNotifications,
  addShownNotifications,
  loadSnackbarEnabled,
  saveSnackbarEnabled,
  loadSoundEnabled,
  saveSoundEnabled,
} from '../utils/notificationStorageDB';

/**
 * Hook to manage notification storage synchronization with IndexedDB
 * - Loads shown notification IDs and snackbar preference on mount
 * - Saves shown notification IDs to IndexedDB when they change
 * - Saves snackbar preference to IndexedDB when it changes
 * - Automatically cleans up stale entries (older than 48 hours)
 * - Clears data when user changes
 */
export function useNotificationStorage(): void {
  const { auth } = useGlobal();
  const [shownNotificationIds, setShownNotificationIds] = useAtom(
    shownNotificationIdsAtom
  );
  const [snackbarEnabled, setSnackbarEnabled] = useAtom(
    notificationSnackbarEnabledAtom
  );
  const [soundEnabled, setSoundEnabled] = useAtom(
    notificationSoundEnabledAtom
  );
  const setPrefsLoadedFor = useSetAtom(notificationPrefsLoadedForAtom);
  
  // Starts empty, so the first run loads even when the name is already known.
  const previousNameRef = useRef<string | null | undefined>(undefined);
  const isInitializedRef = useRef(false);
  const isSavingRef = useRef(false);
  // The alert and sound choices as last read or saved, or null before they
  // are read. A change from these is the viewer's, so it's saved.
  const savedSnackbarRef = useRef<boolean | null>(null);
  const savedSoundRef = useRef<boolean | null>(null);

  // Load data from IndexedDB on mount or when user changes
  useEffect(() => {
    const loadData = async () => {
      if (!auth?.name) {
        // Clear data if no user is authenticated
        savedSnackbarRef.current = null;
        savedSoundRef.current = null;
        setShownNotificationIds([]);
        setSnackbarEnabled(true);
        setSoundEnabled(true);
        setPrefsLoadedFor(null);
        isInitializedRef.current = false;
        return;
      }

      // If user changed, clear current data before loading new user's data
      if (previousNameRef.current && previousNameRef.current !== auth.name) {
        console.log('User name changed, clearing notification storage:', {
          from: previousNameRef.current,
          to: auth.name,
        });
        setShownNotificationIds([]);
        isInitializedRef.current = false;
      }

      try {
        // Load shown notifications (automatically cleans up stale entries)
        const ids = await loadShownNotifications(auth.name);
        setShownNotificationIds(ids);
        isInitializedRef.current = true;
      } catch (error) {
        console.error('Error loading notification storage:', error);
      }

      // Apart from the list above, so a failure there can't stop these
      // from loading, or later changes to them from being saved.
      const [snackbarPref, soundPref] = await Promise.all([
        loadSnackbarEnabled(),
        loadSoundEnabled(),
      ]);
      savedSnackbarRef.current = snackbarPref;
      savedSoundRef.current = soundPref;
      setSnackbarEnabled(snackbarPref);
      setSoundEnabled(soundPref);
      setPrefsLoadedFor(auth.name);
    };

    // Load on mount or when user changes
    if (!auth?.name || previousNameRef.current !== auth.name) {
      loadData();
      previousNameRef.current = auth?.name;
    }
  }, [
    auth?.name,
    setPrefsLoadedFor,
    setShownNotificationIds,
    setSnackbarEnabled,
    setSoundEnabled,
  ]);

  // Save shown notification IDs to IndexedDB when they change
  useEffect(() => {
    const saveIds = async () => {
      if (!auth?.name || !isInitializedRef.current || isSavingRef.current) {
        return;
      }

      try {
        isSavingRef.current = true;
        
        // Only save the new IDs (ones not already in IndexedDB)
        const currentStoredIds = await loadShownNotifications(auth.name);
        const newIds = shownNotificationIds.filter(
          (id) => !currentStoredIds.includes(id)
        );

        if (newIds.length > 0) {
          await addShownNotifications(auth.name, newIds);
        }
      } catch (error) {
        console.error('Error saving shown notification IDs:', error);
      } finally {
        isSavingRef.current = false;
      }
    };

    saveIds();
  }, [auth?.name, shownNotificationIds]);

  // Save the alert and sound choices when the viewer changes them
  useEffect(() => {
    savePreference(savedSnackbarRef, snackbarEnabled, saveSnackbarEnabled);
  }, [snackbarEnabled]);

  useEffect(() => {
    savePreference(savedSoundRef, soundEnabled, saveSoundEnabled);
  }, [soundEnabled]);
}

function savePreference(
  savedRef: { current: boolean | null },
  value: boolean,
  save: (value: boolean) => Promise<void>
): void {
  const saved = savedRef.current;
  if (saved === null || saved === value) return;
  savedRef.current = value;
  save(value).catch((error: unknown) => {
    if (savedRef.current === value) savedRef.current = saved;
    recordError(error, 'Notification settings');
    showError("Couldn't save that on this device. Try again.");
  });
}
