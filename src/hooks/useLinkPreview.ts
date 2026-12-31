import { useEffect, useState } from 'react';
import {
  loadRevLinkPreview,
  quickRevLinkPreview,
  type RevLinkPreview,
} from '../utils/revLinkPreview';

/**
 * A link sticker's card: right away from the link itself, then filled in.
 * With `load` off it stays with what the link itself says, fetching nothing.
 */
export function useLinkPreview(url: string, load = true): RevLinkPreview {
  const [preview, setPreview] = useState(() => quickRevLinkPreview(url));

  useEffect(() => {
    let alive = true;
    setPreview(quickRevLinkPreview(url));
    if (!load) return;
    void loadRevLinkPreview(url).then((loaded) => {
      if (alive) setPreview(loaded);
    });
    return () => {
      alive = false;
    };
  }, [url, load]);

  return preview;
}
