import { useEffect, useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import { optimisticLikesAtom } from '../state/global/likes';
import {
  applyOptimisticLikedPosts,
  currentLikedCatalog,
  loadLikedPostRefs,
  type LikedPostRef,
} from '../utils/likedPosts';

export function useLikedPosts(userName: string) {
  const { identifierOperations } = useGlobal();
  const optimistic = useAtomValue(optimisticLikesAtom);
  const [base, setBase] = useState<LikedPostRef[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [catalogVersion, setCatalogVersion] = useState(0);

  const optimisticAddsKey = useMemo(() => {
    return Object.values(optimistic)
      .filter((item) => item.userName === userName && item.liked)
      .map((item) => item.postId)
      .sort()
      .join('\n');
  }, [optimistic, userName]);

  useEffect(() => {
    if (!userName || !identifierOperations?.hashString) return;
    let mounted = true;
    setIsLoading(true);
    setError(null);
    loadLikedPostRefs({
      userName,
      identifierOperations,
      optimisticPostIds: optimisticAddsKey ? optimisticAddsKey.split('\n') : [],
    })
      .then((posts) => {
        if (!mounted) return;
        setBase(posts);
        setCatalogVersion((version) => version + 1);
        setIsLoading(false);
      })
      .catch((loadError) => {
        console.error('Error loading liked posts:', loadError);
        if (!mounted) return;
        setBase([]);
        setError('Could not load liked posts.');
        setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [identifierOperations, optimisticAddsKey, userName]);

  const posts = useMemo(() => {
    void catalogVersion;
    return applyOptimisticLikedPosts(
      base,
      userName,
      Object.values(optimistic),
      currentLikedCatalog()
    );
  }, [base, catalogVersion, optimistic, userName]);

  return {
    posts,
    isLoading: isLoading || !identifierOperations?.hashString,
    error,
  };
}
