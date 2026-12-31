import { useCallback, useEffect, useRef } from 'react';
import { useAtomValue, useStore } from 'jotai';
import { dismissToast, showLoading, showSuccess, useGlobal } from 'qapp-core';
import { featuredRevsAtom } from '../state/global/featuredRevs';
import { fetchFeaturedRev, publishFeaturedRev } from '../utils/featuredRevQdn';
import { showFailure } from '../utils/showFailure';

/**
 * The Rev `userName` features on their profile, looked up once a session
 * while `enabled` (once they're known to have Revs). On your own profile,
 * `feature` changes it: at once here, and back if Hub doesn't publish it.
 */
export function useFeaturedRev(
  userName: string,
  enabled: boolean
): {
  identifier: string | null;
  /** Whether the lookup has answered. */
  known: boolean;
  feature: (revIdentifier: string | null) => Promise<void>;
} {
  const { auth, identifierOperations } = useGlobal();
  const store = useStore();
  const entry = useAtomValue(featuredRevsAtom)[userName];
  const known = Boolean(entry?.fetched);
  const asked = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !userName || !identifierOperations || known) return;
    if (asked.current === userName) return;
    asked.current = userName;
    void fetchFeaturedRev(userName, identifierOperations).then((identifier) =>
      store.set(featuredRevsAtom, (prev) =>
        prev[userName]?.fetched
          ? prev
          : { ...prev, [userName]: { identifier, fetched: true } }
      )
    );
  }, [enabled, userName, identifierOperations, known, store]);

  const feature = useCallback(
    async (revIdentifier: string | null) => {
      const name = auth?.name;
      if (!name || name !== userName || !identifierOperations) return;
      const previous = store.get(featuredRevsAtom)[name]?.identifier ?? null;
      const set = (identifier: string | null) =>
        store.set(featuredRevsAtom, (prev) => ({
          ...prev,
          [name]: { identifier, fetched: true },
        }));
      set(revIdentifier);
      const loadId = showLoading(
        revIdentifier ? 'Featuring the Rev…' : 'Removing the featured Rev…'
      );
      try {
        await publishFeaturedRev(name, revIdentifier, identifierOperations);
        showSuccess(
          revIdentifier
            ? 'Rev featured on your profile'
            : 'Featured Rev removed from your profile'
        );
      } catch (error) {
        set(previous);
        showFailure(
          error,
          revIdentifier
            ? "Couldn't feature the Rev. Try again."
            : "Couldn't remove the featured Rev. Try again.",
          'Feature Rev'
        );
      } finally {
        // Without an id, it would close every toast.
        if (loadId) dismissToast(loadId);
      }
    },
    [auth?.name, userName, identifierOperations, store]
  );

  return { identifier: entry?.identifier ?? null, known, feature };
}
