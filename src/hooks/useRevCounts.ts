import { useEffect, useMemo, useState } from 'react';
import { useGlobal } from 'qapp-core';
import { useSuperLikeHash } from './useSuperLikes';
import { searchResourcesOverHttp } from '../utils/feedCounts';
import { loadRevCounts, type RevCounts } from '../utils/revCounts';
import {
  revReplyNotificationPrefix,
  revReplyPrefix,
} from '../utils/revReplies';

export interface UseRevCountsResult {
  /** By Rev identifier, once loaded. */
  counts: Record<string, RevCounts>;
  loaded: boolean;
  failed: boolean;
}

/** Likes and replies for each of these Revs, all in one go. */
export function useRevCounts(
  revs: Array<{ identifier: string; created: number }>
): UseRevCountsResult {
  const { identifierOperations } = useGlobal();
  const hash = useSuperLikeHash();
  const key = revs.map((rev) => `${rev.identifier}@${rev.created}`).join('\n');
  // The same Revs ask once, however often the grid draws.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => revs, [key]);
  const [result, setResult] = useState<UseRevCountsResult>({
    counts: {},
    loaded: false,
    failed: false,
  });

  useEffect(() => {
    if (!hash || !identifierOperations || !list.length) return;
    let alive = true;
    void (async () => {
      try {
        const operations = identifierOperations as unknown as Parameters<
          typeof revReplyPrefix
        >[0];
        const replyPrefix = await revReplyNotificationPrefix(operations);
        const counts = await loadRevCounts(list, {
          hash,
          replyPrefix,
          revReplyPrefix: (id) => revReplyPrefix(operations, id),
          search: searchResourcesOverHttp,
        });
        if (alive) setResult({ counts, loaded: true, failed: false });
      } catch (error) {
        console.error('Error counting Rev likes and replies:', error);
        if (alive) setResult({ counts: {}, loaded: true, failed: true });
      }
    })();
    return () => {
      alive = false;
    };
  }, [hash, identifierOperations, list]);

  return result;
}
