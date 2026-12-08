import { useState, useEffect, useCallback } from 'react';
import { useGlobal, EnumCollisionStrength, useListReturn } from 'qapp-core';
import { recordError } from '../utils/errorLog';

// Declare qortalRequest as a global function

/**
 * Hook to check if the current user is following a specific user
 * @param targetUserName - The name of the user to check
 * @returns Whether you follow them, whether the check is running, whether it
 * failed (so the button offers Retry rather than a second follow) and a retry
 */
export function useIsFollowing(targetUserName: string): {
  isFollowing: boolean;
  isLoading: boolean;
  failed: boolean;
  retry: () => void;
} {
  const { identifierOperations, auth, lists } = useGlobal();
  const [followIdentifier, setFollowIdentifier] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const listReturn = useListReturn(followIdentifier || null);

  useEffect(() => {
    // A check for the profile you left doesn't answer for this one.
    let current = true;
    const checkIfFollowing = async () => {
      try {
        setIsLoading(true);
        setFailed(false);
        if (!targetUserName || !identifierOperations || !auth?.name) {
          return;
        }

        // Don't check if user is trying to follow themselves
        if (targetUserName === auth.name) {
          return;
        }

        // Create the follow identifier by hashing separately and concatenating
        const followHash = await identifierOperations.hashString(
          'follow',
          EnumCollisionStrength.HIGH
        );
        const userHash = await identifierOperations.hashString(
          targetUserName,
          EnumCollisionStrength.HIGH
        );

        if (!followHash || !userHash) {
          throw new Error('Failed to create follow identifier');
        }

        const followIdentifier = followHash + userHash;
        if (!current) return;
        setFollowIdentifier(`${followIdentifier}-${auth.name}`);

        // Try to fetch the follow resource
        const res = await lists.fetchResourcesResultsOnly({
          identifier: followIdentifier,
          service: 'DOCUMENT',
          name: auth.name,
          exactMatchNames: true,
          limit: 0,
        });
        lists.addList(`${followIdentifier}-${auth.name}`, res);
      } catch (error) {
        recordError(error, 'Follow check');
        if (current) setFailed(true);
      } finally {
        if (current) setIsLoading(false);
      }
    };

    checkIfFollowing();
    return () => {
      current = false;
    };
  }, [targetUserName, identifierOperations, auth?.name, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { isFollowing: listReturn?.length > 0, isLoading, failed, retry };
}
