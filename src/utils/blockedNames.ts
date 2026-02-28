import { getDefaultStore } from 'jotai';
import { blockedNamesAtom } from '../state/global/blockedNames';

/**
 * Check if a user name is blocked
 * @param userName - The user name to check
 * @returns true if the user is blocked, false otherwise
 */
export function isNameBlocked(userName: string): boolean {
  const store = getDefaultStore();
  const blockedNames = store.get(blockedNamesAtom);
  return blockedNames.has(userName);
}

/**
 * Get all blocked names
 * @returns Set of blocked user names
 */
export function getBlockedNames(): Set<string> {
  const store = getDefaultStore();
  return store.get(blockedNamesAtom);
}

