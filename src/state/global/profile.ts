import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

export interface OwnedGroup {
  groupId: number;
  groupName: string;
  description?: string;
  memberCount?: number;
  [key: string]: any; // Allow for additional properties
}

// Atom to track if the user has a profile
// This will be updated after checking the cache
export const hasProfileAtom = atom<boolean>(false);

// Atom to store profile data (can be expanded as needed)
export const profileDataAtom = atom<{
  bio: string;
  qortalName?: string;
  avatar?: string;
  groups?: number[];
} | null>(null);

// Global atom for attached groups - provides easy access to groups list
export const attachedGroupsAtom = atom<number[]>((get) => {
  const profileData = get(profileDataAtom);
  return profileData?.groups || [];
});

// Atom to track if profile is being fetched/initialized
export const isLoadingProfileAtom = atom<boolean>(true);

// Atom to track which name the current profile data is for
// This prevents showing stale profile data when name changes
export const profileNameAtom = atom<string | null>(null);

// Store map of address -> preferred name for multi-account support
// This allows each address to remember which name they prefer to use
export const preferredNamesMapAtom = atomWithStorage<Record<string, string>>(
  'preferred_qortal_names_by_address',
  {}
);

// Store map of address -> the names it last switched to, most recent first,
// so the name switcher keeps them near the top of a long list
export const recentNamesByAddressAtom = atomWithStorage<
  Record<string, string[]>
>('recent_qortal_names_by_address', {});

// Store map of address-name -> feed filter preference ('all' | 'following')
// This allows each account to remember their feed filter preference
export const feedFilterPreferencesAtom = atomWithStorage<
  Record<string, 'all' | 'following'>
>('feed_filter_preferences_by_address_name', {});

// Atoms for owned groups - fetched once at app level
export const ownedGroupsAtom = atom<OwnedGroup[]>([]);
export const isLoadingOwnedGroupsAtom = atom<boolean>(false);
export const ownedGroupsErrorAtom = atom<string | null>(null);

// Atom to store primary names of group owners that the user is a member of
export const groupOwnerPrimaryNamesAtom = atom<string[]>([]);
export const isLoadingGroupOwnerNamesAtom = atom<boolean>(false);

// Atom to store groups the user is a member of (for looking up group names by ID)
// Null means not yet loaded, Map means loaded (can be empty)
export const memberGroupsAtom = atom<Map<number, string> | null>(null);
/** The member groups couldn't be fetched: Subscriptions offers Retry. */
export const memberGroupsFailedAtom = atom(false);
/** Bumped by Retry to fetch the member groups again. */
export const memberGroupsReloadAtom = atom(0);
