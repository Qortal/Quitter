// Utility functions for managing last viewed notifications timestamp
const LAST_VIEWED_KEY = 'notifications_last_viewed';

export function getLastViewedTimestamp(userName: string): number {
  try {
    const key = `${LAST_VIEWED_KEY}_${userName}`;
    const stored = localStorage.getItem(key);
    return stored ? parseInt(stored, 10) : 0;
  } catch {
    return 0;
  }
}

/**
 * Pass the newest notification time when the list is on screen, so a phone
 * clock that runs behind the node cannot leave that notification unread.
 */
export function setLastViewedNotificationsTimestamp(
  userName: string,
  newestShown = 0
): void {
  const key = `${LAST_VIEWED_KEY}_${userName}`;
  const viewedAt = Math.max(Date.now(), notificationTimeMs(newestShown));
  localStorage.setItem(key, viewedAt.toString());
}

const SEEN_KEY = 'torq_notifications_seen';
/**
 * Room for a whole list marked read at once and many newer ones after it: an
 * old mention can stay listed for months, and is new again once dropped here.
 */
const SEEN_LIMIT = 1000;

export type SeenNotificationMap = Record<string, number>;

const seenListeners = new Set<() => void>();

/** The bell re-checks when notifications are marked seen. */
export function subscribeSeenNotifications(listener: () => void): () => void {
  seenListeners.add(listener);
  return () => {
    seenListeners.delete(listener);
  };
}

function seenStorageKey(userName: string) {
  return `${SEEN_KEY}_${userName}`;
}

export function readSeenNotifications(userName: string): SeenNotificationMap {
  if (!userName.trim() || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(seenStorageKey(userName));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const seen: SeenNotificationMap = {};
    for (const [id, timestamp] of Object.entries(parsed)) {
      if (typeof timestamp === 'number' && Number.isFinite(timestamp)) {
        seen[id] = timestamp;
      }
    }
    return seen;
  } catch {
    return {};
  }
}

export function rememberSeenNotifications(
  userName: string,
  entries: Array<{ id: string; timestamp: number }>
) {
  if (
    !userName.trim() ||
    entries.length === 0 ||
    typeof localStorage === 'undefined'
  ) {
    return;
  }
  const seen = readSeenNotifications(userName);
  for (const entry of entries) {
    if (!entry.id) continue;
    seen[entry.id] = Math.max(seen[entry.id] ?? 0, entry.timestamp);
  }
  const pruned = Object.entries(seen)
    .sort((left, right) => right[1] - left[1])
    .slice(0, SEEN_LIMIT);
  try {
    localStorage.setItem(
      seenStorageKey(userName),
      JSON.stringify(Object.fromEntries(pruned))
    );
  } catch {
    // A full browser store should not block the notification list.
  }
  seenListeners.forEach((listener) => listener());
}

/** Qortal sometimes reports seconds and sometimes milliseconds. */
export function notificationTimeMs(timestamp: number): number {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  return timestamp < 1_000_000_000_000 ? timestamp * 1000 : timestamp;
}

export function notificationWasSeen(
  notification: { id: string; timestamp: number; unread: boolean },
  seen: SeenNotificationMap
): boolean {
  if (!notification.unread) return true;
  const at = seen[notification.id];
  if (at == null) return false;
  return notificationTimeMs(at) >= notificationTimeMs(notification.timestamp);
}
