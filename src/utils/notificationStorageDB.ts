import localforage from 'localforage';

// Configure localforage for notification tracking
const notificationDB = localforage.createInstance({
  name: 'Quitter-App',
  storeName: 'notifications',
  description: 'Stores shown notification IDs with timestamps',
});

export interface ShownNotification {
  id: string; // The notification ID
  timestamp: number; // When it was shown
}

const STORAGE_KEY_PREFIX = 'shown_notifications_';
const SNACKBAR_ENABLED_KEY = 'snackbar_enabled';
const SOUND_ENABLED_KEY = 'notification_sound_enabled';
const STALE_THRESHOLD = 48 * 60 * 60 * 1000; // 48 hours in milliseconds

/**
 * Gets the storage key for a specific user's shown notifications
 */
export function getShownNotificationsKey(userName: string): string {
  return `${STORAGE_KEY_PREFIX}${userName}`;
}

async function readShownEntries(
  userName: string
): Promise<ShownNotification[]> {
  const data = await notificationDB.getItem<ShownNotification[]>(
    getShownNotificationsKey(userName)
  );
  return Array.isArray(data) ? data : [];
}

function freshEntries(
  entries: ShownNotification[],
  now = Date.now()
): ShownNotification[] {
  return entries.filter((item) => now - item.timestamp < STALE_THRESHOLD);
}

/**
 * Loads the shown notifications list for a user from IndexedDB
 * Automatically cleans up entries older than 48 hours
 * @param userName - The authenticated user's name
 * @returns Array of shown notification IDs
 */
export async function loadShownNotifications(
  userName: string
): Promise<string[]> {
  try {
    const data = await readShownEntries(userName);
    if (data.length === 0) {
      return [];
    }

    const validNotifications = freshEntries(data);
    // Keep each entry's own time, or nothing would ever reach 48 hours.
    if (validNotifications.length !== data.length) {
      await notificationDB.setItem(
        getShownNotificationsKey(userName),
        validNotifications
      );
    }

    return validNotifications.map((item) => item.id);
  } catch (error) {
    console.error('Error loading shown notifications from IndexedDB:', error);
    return [];
  }
}

/**
 * Saves the shown notifications list for a user to IndexedDB.
 * An ID that was already stored keeps the time it was first shown.
 * @param userName - The authenticated user's name
 * @param notificationIds - Array of notification IDs to save
 */
export async function saveShownNotifications(
  userName: string,
  notificationIds: string[]
): Promise<void> {
  try {
    const shownAt = new Map(
      (await readShownEntries(userName)).map((item) => [item.id, item.timestamp])
    );
    const now = Date.now();
    const shownNotifications: ShownNotification[] = notificationIds.map(
      (id) => ({ id, timestamp: shownAt.get(id) ?? now })
    );

    await notificationDB.setItem(
      getShownNotificationsKey(userName),
      shownNotifications
    );
  } catch (error) {
    console.error('Error saving shown notifications to IndexedDB:', error);
    throw error;
  }
}

/**
 * Adds notification IDs to the shown list
 * @param userName - The authenticated user's name
 * @param notificationIds - The notification IDs to add
 */
export async function addShownNotifications(
  userName: string,
  notificationIds: string[]
): Promise<void> {
  try {
    const stored = await readShownEntries(userName);
    const now = Date.now();
    const current = freshEntries(stored, now);
    const known = new Set(current.map((item) => item.id));
    const added: ShownNotification[] = [];
    for (const id of notificationIds) {
      if (known.has(id)) continue;
      known.add(id);
      added.push({ id, timestamp: now });
    }

    if (added.length > 0 || current.length !== stored.length) {
      await notificationDB.setItem(
        getShownNotificationsKey(userName),
        current.concat(added)
      );
    }
  } catch (error) {
    console.error('Error adding shown notifications:', error);
    throw error;
  }
}

/**
 * Clears all shown notifications for a user
 * @param userName - The authenticated user's name
 */
export async function clearShownNotifications(userName: string): Promise<void> {
  try {
    const key = getShownNotificationsKey(userName);
    await notificationDB.removeItem(key);
  } catch (error) {
    console.error('Error clearing shown notifications:', error);
    throw error;
  }
}

/**
 * Loads the snackbar enabled preference
 * @returns True if snackbar is enabled, defaults to true
 */
export async function loadSnackbarEnabled(): Promise<boolean> {
  try {
    const enabled = await notificationDB.getItem<boolean>(SNACKBAR_ENABLED_KEY);
    return enabled !== null ? enabled : true; // Default to enabled
  } catch (error) {
    console.error('Error loading snackbar preference:', error);
    return true;
  }
}

/**
 * Saves the snackbar enabled preference
 * @param enabled - Whether the snackbar is enabled
 */
export async function saveSnackbarEnabled(enabled: boolean): Promise<void> {
  try {
    await notificationDB.setItem(SNACKBAR_ENABLED_KEY, enabled);
  } catch (error) {
    console.error('Error saving snackbar preference:', error);
    throw error;
  }
}

/**
 * Loads the notification sound enabled preference
 * @returns True if sound is enabled, defaults to true
 */
export async function loadSoundEnabled(): Promise<boolean> {
  try {
    const enabled = await notificationDB.getItem<boolean>(SOUND_ENABLED_KEY);
    return enabled !== null ? enabled : true; // Default to enabled
  } catch (error) {
    console.error('Error loading sound preference:', error);
    return true;
  }
}

/**
 * Saves the notification sound enabled preference
 * @param enabled - Whether the sound is enabled
 */
export async function saveSoundEnabled(enabled: boolean): Promise<void> {
  try {
    await notificationDB.setItem(SOUND_ENABLED_KEY, enabled);
  } catch (error) {
    console.error('Error saving sound preference:', error);
    throw error;
  }
}

/**
 * Manually cleanup stale notification entries for a user
 * Called automatically by loadShownNotifications, but can be called manually if needed
 * @param userName - The authenticated user's name
 * @returns Number of entries cleaned up
 */
export async function cleanupStaleNotifications(
  userName: string
): Promise<number> {
  try {
    const key = getShownNotificationsKey(userName);
    const data = await notificationDB.getItem<ShownNotification[]>(key);
    
    if (!data || data.length === 0) {
      return 0;
    }

    const now = Date.now();
    const validNotifications = data.filter(
      (item) => now - item.timestamp < STALE_THRESHOLD
    );

    const cleanedCount = data.length - validNotifications.length;

    if (cleanedCount > 0) {
      await notificationDB.setItem(key, validNotifications);
    }

    return cleanedCount;
  } catch (error) {
    console.error('Error cleaning up stale notifications:', error);
    return 0;
  }
}

export default notificationDB;

