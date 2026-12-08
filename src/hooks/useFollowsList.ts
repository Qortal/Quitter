import { useCallback, useEffect, useRef } from 'react';
import { useGlobal } from 'qapp-core';
import { useAtom } from 'jotai';
import {
  followedUsersAtom,
  isLoadingFollowsAtom,
  followsErrorAtom,
  FollowedUser,
} from '../state/global/follows';
import { fetchOwnFollowResources } from '../utils/followResources';

// Re-export the type for convenience
export type { FollowedUser } from '../state/global/follows';

// Declare qortalRequest as a global function

/**
 * Hook to fetch and track the list of users that the authenticated user is following
 * Automatically fetches when the user's name becomes available
 * Stores data in Jotai atoms for app-wide access
 * @returns Array of users that the current user follows, loading state, and refetch function
 */
export function useFollowsList(): {
  followedUsers: FollowedUser[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
} {
  const { identifierOperations, auth, lists } = useGlobal();
  const [followedUsers, setFollowedUsers] = useAtom(followedUsersAtom);
  const [isLoading, setIsLoading] = useAtom(isLoadingFollowsAtom);
  const [error, setError] = useAtom(followsErrorAtom);

  // `fresh` after a follow or unfollow; at startup the device list's search
  // (useFollowingStorage) answers both.
  const fetchFollows = async (fresh = false) => {
    try {
      if (!auth?.name || !identifierOperations) {
        setFollowedUsers([]);
        return;
      }

      setIsLoading(true);
      setError(null);

      // Every follow resource the current user has published
      const followResources = await fetchOwnFollowResources(
        lists,
        identifierOperations,
        auth.name,
        { fresh }
      );

      // Extract the user names from the follow data
      const users: FollowedUser[] = [];

      for (const resource of followResources) {
        try {
          // The data should contain the targetUserName
          if (resource) {
            users.push({
              userName: resource.name,
              followIdentifier: resource.identifier,
              timestamp: resource.updated || resource.created || 0,
            });
          }
        } catch (parseError) {
          console.error('Error parsing follow resource:', parseError, resource);
        }
      }

      setFollowedUsers(users);
    } catch (err) {
      console.error('Error fetching follows:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch follows');
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch follows when the user's name becomes available
  useEffect(() => {
    fetchFollows();
  }, [auth?.name, identifierOperations]);

  // One refetch for the life of the component. A new function on every
  // render changed the follow handlers, and with them every feed card.
  const fetchFollowsRef = useRef(fetchFollows);
  fetchFollowsRef.current = fetchFollows;
  const refetch = useCallback(() => fetchFollowsRef.current(true), []);

  return {
    followedUsers,
    isLoading,
    error,
    refetch,
  };
}
