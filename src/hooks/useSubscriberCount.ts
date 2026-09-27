import { useEffect, useState } from 'react';
import { useGlobal } from 'qapp-core';
import {
  loadProfileSubscriptions,
  peekProfileSubscriptions,
  subscribeProfileSubscriptions,
} from '../utils/profileSubscriptions';

/**
 * Subscriber total for a profile that has launched a subscription.
 * Null until that account's subscriptions are known, and when it has none.
 */
export function useSubscriberCount(
  userName: string,
  groupIds?: number[]
): number | null {
  const { identifierOperations } = useGlobal();
  const attachedKey = (groupIds || [])
    .filter((id) => Number.isFinite(id) && id > 0)
    .join(',');
  const [count, setCount] = useState<number | null>(
    () => peekProfileSubscriptions(userName)?.subscriberCount ?? null
  );

  useEffect(() => {
    setCount(peekProfileSubscriptions(userName)?.subscriberCount ?? null);
    const stop = subscribeProfileSubscriptions(userName, () => {
      setCount(peekProfileSubscriptions(userName)?.subscriberCount ?? null);
    });
    let cancelled = false;
    void loadProfileSubscriptions(
      userName,
      attachedKey
        .split(',')
        .map((value) => Number(value))
        .filter((id) => Number.isFinite(id) && id > 0),
      identifierOperations
    ).then((entry) => {
      if (!cancelled) setCount(entry.subscriberCount);
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [attachedKey, identifierOperations, userName]);

  return count;
}
