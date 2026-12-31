import { atom } from 'jotai';

// Atom to store the list of blocked user names
export const blockedNamesAtom = atom<Set<string>>(new Set<string>());

// Atom to track if blocked names are currently being loaded
export const isLoadingBlockedNamesAtom = atom<boolean>(false);

// Atom to store any error that occurred while fetching blocked names
export const blockedNamesErrorAtom = atom<string | null>(null);

// Atom to track if blocked names have been fetched at least once
export const hasFetchedBlockedNamesAtom = atom<boolean>(false);
