import { useEffect, useRef, useCallback } from 'react';
import { useGlobal, EnumCollisionStrength } from 'qapp-core';
import {
  loadFollowingList,
  saveFollowingList,
  addFollowedUser,
} from '../utils/followingStorageDB';

// Configuration
const FETCH_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes
const VALIDATION_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Hook to sync followed user names in the background using IndexedDB.
 *
 * This hook runs background sync operations and DOES NOT return any reactive state.
 * It will not cause re-renders in the component that uses it.
 *
 * Use `useFollowingListDB` hook to read the synced names.
 *
 * Features:
 * - Fetches all followed user names in a single batched POST request
 * - Validates identifiers still exist every 30 minutes
 * - Persists data in IndexedDB keyed by authenticated user's name
 * - Automatically initializes on mount
 */
export function useFollowingStorage(): void {
  const { auth, identifierOperations, lists } = useGlobal();

  // Refs for managing intervals and tracking state (no reactive state)
  const fetchIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const validationIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const pendingIdentifiersRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);
  const isInitializedRef = useRef(false);
  const currentUserRef = useRef<string | null>(null);
  const isFetchingRef = useRef(false);

  /**
   * Fetches the follow resources list (metadata only)
   */
  const fetchFollowResources = useCallback(
    async (userName: string) => {
      if (!identifierOperations || !lists) return [];

      try {
        const followHash = await identifierOperations.hashString(
          'follow',
          EnumCollisionStrength.HIGH
        );

        if (!followHash) return [];

        const resources = await lists.fetchResourcesResultsOnly({
          identifier: followHash,
          service: 'DOCUMENT',
          name: userName,
          exactMatchNames: true,
          limit: 0,
        });

        return resources || [];
      } catch (error) {
        console.error('Error fetching follow resources:', error);
        return [];
      }
    },
    [identifierOperations, lists]
  );

  /**
   * Fetches all pending identifiers in a single batched POST request,
   * decodes each base64 data payload, and saves resolved names to IndexedDB.
   */
  const fetchBatch = useCallback(async (userName: string) => {
    if (!isMountedRef.current || isFetchingRef.current) return;

    const pendingArray = Array.from(pendingIdentifiersRef.current);
    if (pendingArray.length === 0) return;

    isFetchingRef.current = true;

    try {
      const response = await fetch('/arbitrary/resources/onchain/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          pendingArray.map((identifier) => ({
            service: 'DOCUMENT',
            name: userName,
            identifier,
          }))
        ),
      });

      if (!response.ok) {
        console.warn(
          `Batch fetch failed: ${response.status} ${response.statusText}`
        );
        return;
      }

      const results: Array<{
        service: string;
        name: string;
        identifier: string;
        data: string | null;
        error: string | null;
      }> = await response.json();

      if (!isMountedRef.current) return;

      const now = Date.now();

      for (const result of results) {
        if (!result.data || result.error) continue;

        try {
          const json = JSON.parse(atob(result.data));
          const followedName =
            typeof json.followedName === 'string'
              ? json.followedName.trim()
              : '';

          if (followedName && followedName !== userName) {
            await addFollowedUser(userName, {
              name: followedName,
              identifier: result.identifier,
              lastValidated: now,
            });
          }
        } catch {
          console.warn(
            'Failed to decode follow data for identifier:',
            result.identifier
          );
        }

        pendingIdentifiersRef.current.delete(result.identifier);
      }
    } catch (error) {
      console.error('Error fetching batch:', error);
    } finally {
      isFetchingRef.current = false;
    }
  }, []);

  /**
   * Validates that stored identifiers still exist in the current resources
   */
  const validateIdentifiers = useCallback(
    async (userName: string) => {
      if (!isMountedRef.current) return;

      try {
        const resources = await fetchFollowResources(userName);
        const currentIdentifiers = new Set(
          resources.map((r: any) => r.identifier)
        );

        const storedUsers = await loadFollowingList(userName);
        const validUsers = storedUsers.filter((stored) =>
          currentIdentifiers.has(stored.identifier)
        );

        // Update lastValidated for valid users
        const updatedUsers = validUsers.map((u) => ({
          ...u,
          lastValidated: Date.now(),
        }));

        if (isMountedRef.current) {
          await saveFollowingList(userName, updatedUsers);
        }
      } catch (error) {
        console.error('Error validating identifiers:', error);
      }
    },
    [fetchFollowResources]
  );

  /**
   * Initializes the sync process
   */
  const initializeSync = useCallback(
    async (userName: string) => {
      if (!isMountedRef.current) return;

      try {
        // Load existing stored users
        const storedUsers = await loadFollowingList(userName);

        // Fetch current follow resources
        const resources = await fetchFollowResources(userName);
        const resourceIdentifiers = new Set(
          resources.map((r: any) => r.identifier)
        );

        // Find identifiers we haven't fetched yet
        const storedUsersByIdentifier = new Map(
          storedUsers.map((u) => [u.identifier, u])
        );
        const newIdentifiers = Array.from(resourceIdentifiers).filter((id) => {
          const storedUser = storedUsersByIdentifier.get(id as string);
          return (
            !storedUser || !storedUser.name || storedUser.name === userName
          );
        }) as string[];

        // Add new identifiers to pending queue
        pendingIdentifiersRef.current = new Set(newIdentifiers);

        // Filter out stored users for identifiers that no longer exist
        const validStoredUsers = storedUsers.filter(
          (u) =>
            resourceIdentifiers.has(u.identifier) &&
            u.name &&
            u.name !== userName
        );

        if (isMountedRef.current) {
          await saveFollowingList(userName, validStoredUsers);

          // Start fetching first batch immediately if there are pending
          if (pendingIdentifiersRef.current.size > 0) {
            fetchBatch(userName);
          }
        }
      } catch (error) {
        console.error('Error initializing sync:', error);
      }
    },
    [fetchFollowResources, fetchBatch]
  );

  // Initialize when user changes
  useEffect(() => {
    const userName = auth?.name;

    if (!userName) {
      currentUserRef.current = null;
      isInitializedRef.current = false;
      return;
    }

    // Only initialize once per user
    if (currentUserRef.current === userName && isInitializedRef.current) {
      return;
    }

    currentUserRef.current = userName;
    isInitializedRef.current = true;
    initializeSync(userName);
  }, [auth?.name, initializeSync]);

  // Set up fetch interval (every 3 minutes)
  useEffect(() => {
    const userName = auth?.name;
    if (!userName) return;

    fetchIntervalRef.current = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (pendingIdentifiersRef.current.size > 0) {
        fetchBatch(userName);
      } else {
        // If no pending, check for new resources
        initializeSync(userName);
      }
    }, FETCH_INTERVAL_MS);

    return () => {
      if (fetchIntervalRef.current) {
        clearInterval(fetchIntervalRef.current);
      }
    };
  }, [auth?.name, fetchBatch, initializeSync]);

  // Set up validation interval (every 30 minutes)
  useEffect(() => {
    const userName = auth?.name;
    if (!userName) return;

    validationIntervalRef.current = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      validateIdentifiers(userName);
    }, VALIDATION_INTERVAL_MS);

    return () => {
      if (validationIntervalRef.current) {
        clearInterval(validationIntervalRef.current);
      }
    };
  }, [auth?.name, validateIdentifiers]);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      if (fetchIntervalRef.current) {
        clearInterval(fetchIntervalRef.current);
      }
      if (validationIntervalRef.current) {
        clearInterval(validationIntervalRef.current);
      }
    };
  }, []);

  // This hook returns nothing - it only runs background sync
}
