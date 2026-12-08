import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAppMentionSuggestions,
  type AppMentionSuggestion,
} from '../utils/appMentions';

/** Q-Apps and websites matching what follows "@", looked up as you type. */
export function useAppMentionSearch() {
  const [apps, setApps] = useState<AppMentionSuggestion[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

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
    setApps([]);
  }, []);

  const search = useCallback((query: string) => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      requestIdRef.current += 1;
      setApps([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      try {
        const found = await fetchAppMentionSuggestions(trimmed);
        if (requestIdRef.current === requestId) setApps(found);
      } catch (error) {
        console.error('Error searching Q-Apps:', error);
        if (requestIdRef.current === requestId) setApps([]);
      }
    }, 260);
  }, []);

  return { apps, search, reset };
}
