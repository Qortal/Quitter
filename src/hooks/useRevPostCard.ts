import { useEffect, useState } from 'react';
import type { RevPostSnapshot } from '../utils/revLayers';
import { loadRevPostCard, peekRevPostCard } from '../utils/revPostCard';

/**
 * A Torq post link's card: the snapshot the Rev carries, or else one loaded
 * now (an older Rev, or one still being made). With `load` off it fetches
 * nothing, and without a card already loaded shows what the link says.
 */
export function useRevPostCard(
  url: string,
  stored: RevPostSnapshot | undefined,
  load = true
): { post: RevPostSnapshot | null; loading: boolean } {
  const fetching = Boolean(url) && load && !stored;
  const [loaded, setLoaded] = useState<{
    url: string;
    post: RevPostSnapshot | null;
  } | null>(null);

  useEffect(() => {
    if (!fetching) return;
    let alive = true;
    void loadRevPostCard(url).then((post) => {
      if (alive) setLoaded({ url, post });
    });
    return () => {
      alive = false;
    };
  }, [url, fetching]);

  if (stored) return { post: stored, loading: false };
  // One already loaded shows at once, even where nothing is fetched.
  const known = url ? peekRevPostCard(url) : null;
  if (known) return { post: known, loading: false };
  if (!fetching) return { post: null, loading: false };
  if (loaded?.url === url) return { post: loaded.post, loading: false };
  return { post: null, loading: true };
}
