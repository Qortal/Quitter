import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchMentionNameSuggestions,
  matchingFollowedNames,
  rankMentionSuggestions,
} from '../utils/mentionSearch';

export function useMentionSearch(followedNames: string[]) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  const followedNamesRef = useRef(followedNames);
  followedNamesRef.current = followedNames;

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const reset = useCallback(() => {
    requestIdRef.current += 1;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setSuggestions([]);
    setIsSearching(false);
  }, []);

  const search = useCallback((query: string) => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const followed = followedNamesRef.current;
    const trimmed = query.trim();

    if (!trimmed) {
      requestIdRef.current += 1;
      setIsSearching(false);
      setSuggestions(rankMentionSuggestions(followed, '', followed));
      return;
    }

    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      try {
        const names = await fetchMentionNameSuggestions(query, followed);
        if (requestIdRef.current !== requestId) return;
        setSuggestions(names);
      } catch (error) {
        console.error('Error searching users:', error);
        if (requestIdRef.current !== requestId) return;
        setSuggestions(matchingFollowedNames(followed, trimmed));
      } finally {
        if (requestIdRef.current === requestId) {
          setIsSearching(false);
        }
      }
    }, 220);
  }, []);

  return {
    suggestions,
    isSearching,
    search,
    reset,
  };
}
