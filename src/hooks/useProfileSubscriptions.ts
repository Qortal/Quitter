import { useEffect, useState } from 'react';
import { useGlobal } from 'qapp-core';
import {
  loadProfileSubscriptions,
  peekProfileSubscriptions,
  subscribeProfileSubscriptions,
  type ProfileSubscriptionEntry,
} from '../utils/profileSubscriptions';

const EMPTY: ProfileSubscriptionEntry = {
  subscriptions: [],
  subscriberCount: null,
};

/** Cached subscription list for a profile. Shows the last result on the first paint. */
export function useProfileSubscriptions(
  userName: string,
  groupIds?: number[]
): ProfileSubscriptionEntry {
  const { identifierOperations } = useGlobal();
  const attachedKey = (groupIds || [])
    .filter((id) => Number.isFinite(id) && id > 0)
    .join(',');
  const [entry, setEntry] = useState<ProfileSubscriptionEntry>(
    () => peekProfileSubscriptions(userName) ?? EMPTY
  );

  useEffect(() => {
    setEntry(peekProfileSubscriptions(userName) ?? EMPTY);
    const stop = subscribeProfileSubscriptions(userName, () => {
      setEntry(peekProfileSubscriptions(userName) ?? EMPTY);
    });
    let cancelled = false;
    void loadProfileSubscriptions(
      userName,
      attachedKey
        .split(',')
        .map((value) => Number(value))
        .filter((id) => Number.isFinite(id) && id > 0),
      identifierOperations
    ).then((next) => {
      if (!cancelled) setEntry(next);
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [attachedKey, identifierOperations, userName]);

  return entry;
}
