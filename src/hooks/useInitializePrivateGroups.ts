import { useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  groupOwnerPrimaryNamesAtom,
  groupPostTimesAtom,
  isLoadingGroupOwnerNamesAtom,
  memberGroupsAtom,
  memberGroupsFailedAtom,
  memberGroupsReloadAtom,
  postableGroupIdsAtom,
  privateGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../state/global/profile';
import {
  cachePrivateGroups,
  canPostToGroup,
  fetchPrivateGroups,
  findGroupPostTimes,
  findSubscriptionGroupIds,
  readCachedPrivateGroups,
  type GroupIdentifierOps,
  type PrivateGroup,
  type PrivateGroupsSnapshot,
} from '../utils/privateGroups';
import { recordError } from '../utils/errorLog';

/** Home waits this long for a first open's groups, then goes without. */
export const HOME_GROUPS_WAIT_MS = 2000;

function ownerNames(groups: PrivateGroup[]): string[] {
  return [...new Set(groups.map((group) => group.ownerName).filter(Boolean))];
}

/**
 * Loads the closed groups the viewer is in, which of them are subscriptions,
 * and which have Torq posts. Always on: a post sent to a group reaches every
 * member, whatever their settings. The last result kept on the device shows
 * at once while a fresh one loads.
 */
export function useInitializePrivateGroups() {
  const { auth, identifierOperations } = useGlobal();
  const address = auth?.address;
  const setPrivateGroups = useSetAtom(privateGroupsAtom);
  const setMemberGroups = useSetAtom(memberGroupsAtom);
  const setOwnerNames = useSetAtom(groupOwnerPrimaryNamesAtom);
  const setSubscriptionIds = useSetAtom(subscriptionGroupIdsAtom);
  const setPostTimes = useSetAtom(groupPostTimesAtom);
  const setPostable = useSetAtom(postableGroupIdsAtom);
  const setIsLoading = useSetAtom(isLoadingGroupOwnerNamesAtom);
  const setFailed = useSetAtom(memberGroupsFailedAtom);
  const reload = useAtomValue(memberGroupsReloadAtom);

  useEffect(() => {
    let cancelled = false;
    const showGroups = (groups: PrivateGroup[]) => {
      setPrivateGroups(groups);
      setMemberGroups(
        new Map(groups.map((group) => [group.groupId, group.groupName]))
      );
      setOwnerNames(ownerNames(groups));
    };
    const showSubscriptions = (
      groups: PrivateGroup[],
      subscriptionIds: number[]
    ) => {
      setSubscriptionIds(subscriptionIds);
      setPostable(
        groups
          .filter((group) => canPostToGroup(group, address, subscriptionIds))
          .map((group) => group.groupId)
      );
    };
    const show = (snapshot: PrivateGroupsSnapshot) => {
      showGroups(snapshot.groups);
      showSubscriptions(snapshot.groups, snapshot.subscriptionIds);
      setPostTimes(snapshot.postTimes);
    };

    if (!address) {
      show({ groups: [], subscriptionIds: [], postTimes: {} });
      setFailed(false);
      setIsLoading(false);
      return;
    }

    const cached = readCachedPrivateGroups(address);
    if (cached) {
      show(cached);
    } else {
      // Another account's groups must not show while this one's load.
      setPrivateGroups(null);
      setMemberGroups(null);
      setSubscriptionIds(null);
      setPostable(null);
      setPostTimes(null);
    }
    setIsLoading(!cached);
    setFailed(false);
    // A slow node must not hold Home up. Its groups join when they come.
    const unblock = cached
      ? 0
      : window.setTimeout(() => {
          if (!cancelled) setPostTimes((times) => times ?? {});
        }, HOME_GROUPS_WAIT_MS);

    const load = async () => {
      try {
        const groups = await fetchPrivateGroups(address);
        if (cancelled) return;
        showGroups(groups);
        const ops = identifierOperations as unknown as
          | GroupIdentifierOps
          | undefined;
        if (!ops) {
          showSubscriptions(groups, cached?.subscriptionIds ?? []);
          setPostTimes(cached?.postTimes ?? {});
          return;
        }
        // A failed check keeps what was known, so nothing goes missing.
        const [subscriptionIds, postTimes] = await Promise.all([
          findSubscriptionGroupIds(groups, ops).catch((error) => {
            recordError(error, 'Private groups');
            return cached?.subscriptionIds ?? [];
          }),
          findGroupPostTimes(groups, ops).catch((error) => {
            recordError(error, 'Private groups');
            return cached?.postTimes ?? {};
          }),
        ]);
        if (cancelled) return;
        const memberIds = new Set(groups.map((group) => group.groupId));
        const snapshot: PrivateGroupsSnapshot = {
          groups,
          subscriptionIds: subscriptionIds.filter((id) => memberIds.has(id)),
          postTimes: Object.fromEntries(
            Object.entries(postTimes).filter(([id]) =>
              memberIds.has(Number(id))
            )
          ),
        };
        show(snapshot);
        cachePrivateGroups(address, snapshot);
      } catch (error) {
        if (cancelled) return;
        console.error('Error fetching private groups:', error);
        recordError(error, 'Private groups');
        setFailed(true);
        // Home must not wait on groups that could not load.
        if (!cached) {
          showSubscriptions([], []);
          setPostTimes({});
        }
      } finally {
        window.clearTimeout(unblock);
        if (!cancelled) setIsLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(unblock);
    };
  }, [
    address,
    identifierOperations,
    reload,
    setFailed,
    setIsLoading,
    setMemberGroups,
    setOwnerNames,
    setPostTimes,
    setPostable,
    setPrivateGroups,
    setSubscriptionIds,
  ]);
}
