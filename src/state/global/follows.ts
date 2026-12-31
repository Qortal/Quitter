import { atom } from 'jotai';

export interface FollowedUser {
  userName: string;
  followIdentifier: string;
  timestamp: number;
}

// Atom to store the list of users the authenticated user is following
export const followedUsersAtom = atom<FollowedUser[]>([]);

// Atom to track if follows are currently being loaded
export const isLoadingFollowsAtom = atom<boolean>(false);

// Atom to store any error that occurred while fetching follows
export const followsErrorAtom = atom<string | null>(null);

/**
 * Follow and unfollow as the app does them (publish, then the local list),
 * for cards deep in the feed. Null until the app is up.
 */
export interface FollowActions {
  /** Who is signed in: their own channel has nothing to follow. */
  viewer: string;
  follow: (name: string) => Promise<void>;
  unfollow: (name: string) => Promise<void>;
}

export const followActionsAtom = atom<FollowActions | null>(null);
