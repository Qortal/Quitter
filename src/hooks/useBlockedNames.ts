import { useCallback } from 'react';
import { useAtom } from 'jotai';
import {
  blockedNamesAtom,
  isLoadingBlockedNamesAtom,
  blockedNamesErrorAtom,
  hasFetchedBlockedNamesAtom,
} from '../state/global/blockedNames';
import { storeBlockedNames } from '../utils/blockedNames';

// Declare qortalRequest as a global function

/**
 * Hook to fetch and manage the list of blocked user names
 * Automatically fetches at mount (does not depend on authentication)
 * Stores data in Jotai atoms for app-wide access
 * @returns Set of blocked names, loading state, error state, and refetch function
 */
export function useBlockedNames(): {
  blockedNames: Set<string>;
  isLoading: boolean;
  error: string | null;
  hasFetched: boolean;
  refetch: () => Promise<void>;
} {
  const [blockedNames, setBlockedNames] = useAtom(blockedNamesAtom);
  const [isLoading, setIsLoading] = useAtom(isLoadingBlockedNamesAtom);
  const [error, setError] = useAtom(blockedNamesErrorAtom);
  const [hasFetched, setHasFetched] = useAtom(hasFetchedBlockedNamesAtom);

  const fetchBlockedNames = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      const listName = `blockedNames`;

      const response = await qortalRequest({
        action: 'GET_LIST_ITEMS',
        list_name: listName,
      });

      // Handle the response - it should be an array of strings (user names)
      if (response && Array.isArray(response)) {
        const blockedSet = new Set<string>(response);
        setBlockedNames(blockedSet);
        storeBlockedNames([...blockedSet]);
      } else {
        // If response is not an array or is empty, set empty set
        setBlockedNames(new Set());
      }
      setHasFetched(true);
    } catch (err) {
      console.error('Error fetching blocked names:', err);
      setError(
        err instanceof Error ? err.message : 'Failed to fetch blocked names'
      );
      // The list from the last launch, if any, stays until a fetch works:
      // emptying it would show everyone blocked again.
      setHasFetched(false);
    } finally {
      setIsLoading(false);
    }
  }, [setBlockedNames, setError, setHasFetched, setIsLoading]);

  return {
    blockedNames,
    isLoading,
    error,
    hasFetched,
    refetch: fetchBlockedNames,
  };
}
