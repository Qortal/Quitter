import { useEffect, useMemo, useState } from 'react';
import { EnumCollisionStrength, useGlobal, useListReturn } from 'qapp-core';
import { collectReactionUsers, type ReactionUser } from './reactionUsers';
import {
  cachedHashString,
  searchQdnResources,
} from '../utils/qdnResourceSearch';

export type Liker = ReactionUser;

export interface UseLikesResult {
  count: number;
  likers: Liker[];
  isLoading: boolean;
}

/**
 * Likes for a post. Each like is a DOCUMENT published under the liker's
 * Qortal name with identifier hash('like') + hash(postId).
 */
export function useLikes(
  postIdentifier: string,
  shouldFetch: boolean = true
): UseLikesResult {
  const { identifierOperations, lists } = useGlobal();
  const [likeIdentifier, setLikeIdentifier] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState(false);
  const listReturn = useListReturn(likeIdentifier || null);

  useEffect(() => {
    setHasFetched(false);
    setLikeIdentifier(null);
  }, [postIdentifier]);

  useEffect(() => {
    if (!shouldFetch || hasFetched) return;

    const fetchLikes = async () => {
      try {
        if (!postIdentifier || !identifierOperations) return;

        const likeHash = await cachedHashString(
          identifierOperations,
          'like',
          EnumCollisionStrength.HIGH
        );
        const postHash = await cachedHashString(
          identifierOperations,
          postIdentifier,
          EnumCollisionStrength.HIGH
        );

        if (!likeHash || !postHash) {
          console.error('Failed to create like identifier');
          setHasFetched(true);
          return;
        }

        const identifier = likeHash + postHash;
        setLikeIdentifier(identifier);

        const res = await searchQdnResources(lists, {
          identifier,
          service: 'DOCUMENT',
        });
        lists.addList(identifier, res);
        setHasFetched(true);
      } catch (error) {
        console.error('Error fetching likes:', error);
        setHasFetched(true);
      }
    };

    void fetchLikes();
  }, [postIdentifier, identifierOperations, shouldFetch, hasFetched, lists]);

  const likers = useMemo(
    () => collectReactionUsers(listReturn || []),
    [listReturn]
  );

  return {
    count: listReturn?.length || 0,
    likers,
    isLoading: Boolean(shouldFetch && !hasFetched),
  };
}
