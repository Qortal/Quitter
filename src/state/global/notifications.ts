import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { notificationsToShow } from '../../utils/notifications';
import {
  followedPostNotificationsHiddenAtom,
  hiddenUsersAtom,
  revsHiddenAtom,
} from './settings';

export interface Notification {
  id: string;
  type:
    | 'follower'
    | 'unfollow'
    | 'mention'
    | 'rev-mention'
    | 'reply'
    | 'rev-reply'
    | 'like'
    | 'superlike'
    | 'post';
  userName: string;
  /** People included in a combined like notification, newest first. */
  actorNames?: string[];
  userAvatar?: string;
  message: string;
  timestamp: number;
  unread: boolean;
  postId?: string;
  postName?: string;
  /** The Rev a rev-mention, rev-reply or SuperLike on a Rev opens. */
  revName?: string;
  revIdentifier?: string;
  /**
   * A Rev reply that answers or mentions you: it opens its Rev with the
   * replies showing (the Rev's poster is read from the reply).
   */
  replyName?: string;
  replyIdentifier?: string;
  /** A SuperLike's emoji, QORT and document (its message is read on demand). */
  emoji?: string;
  amount?: number;
  superLikeIdentifier?: string;
}

// Atom to store all notifications
export const notificationsAtom = atom<Notification[]>([]);

/**
 * The notifications to show and count, without what Settings hides, so
 * hiding someone, turning Revs off or hiding posts from people you follow
 * takes effect at once.
 */
export const visibleNotificationsAtom = atom((get) =>
  notificationsToShow(
    get(notificationsAtom),
    get(hiddenUsersAtom),
    get(revsHiddenAtom),
    get(followedPostNotificationsHiddenAtom)
  )
);

// Atom to track which name the current notifications are for
// This prevents showing stale notifications when name changes
export const notificationsUserNameAtom = atom<string | null>(null);

// Atom to track if notifications are currently being loaded
export const isLoadingNotificationsAtom = atom<boolean>(false);

// Atom to store any error that occurred while fetching notifications
export const notificationsErrorAtom = atom<string | null>(null);

// Atom to track user's preference for notification snackbar
// Stored in IndexedDB via hook
export const notificationSnackbarEnabledAtom = atom<boolean>(true);

// Atom to track user's preference for notification sound
// Stored in IndexedDB via hook
export const notificationSoundEnabledAtom = atom<boolean>(true);

// The name whose alert and sound choices have been read from the device,
// null before. Until then a change to them is the read, not the viewer's.
export const notificationPrefsLoadedForAtom = atom<string | null>(null);

// A new notification's card is up in the lower corner, for a few seconds.
export const arrivalShownAtom = atom(false);

// Atom to track which notification IDs have already been shown in a snackbar
// Stored in IndexedDB via hook, automatically cleaned up after 48 hours
export const shownNotificationIdsAtom = atom<string[]>([]);

// Atom to track if there are unread notifications (for badge indicator)
// Updated by Sidebar useEffect and cleared when notifications are viewed
export const hasUnreadNotificationsAtom = atom<boolean>(false);

// Atom to track if the user has granted notification permission (via Qortal NOTIFICATION_PERMISSION)
export const notificationPermissionAtom = atom<boolean | null>(null);

// Atom to track if the connected Qortal client supports the NOTIFICATION_PERMISSION action
export const hubNotificationSupportedAtom = atom<boolean>(false);

// Persisted map of address -> true for users who have declined the notification permission prompt.
// Keyed by address so each account's choice is tracked independently.
export const declinedNotificationPermissionAtom = atomWithStorage<
  Record<string, boolean>
>('quitter-declined-notification-permission', {});
