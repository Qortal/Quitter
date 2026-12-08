import { createContext, useContext, useState } from 'react';

/** True while this card's feed slot is near the screen (FeedWindowSlot). */
export const FeedWindowNearContext = createContext(false);

/**
 * Whether the feed window has had this card near the screen since it
 * mounted. A card the window brings back loads its parts (a reply's parent,
 * counts, a decrypted body) about a screen and a half ahead, so nothing
 * grows once it is in view. Outside a feed slot it stays false.
 */
export function useNearInFeedWindow(): boolean {
  const near = useContext(FeedWindowNearContext);
  const [seen, setSeen] = useState(near);
  if (near && !seen) setSeen(true);
  return seen || near;
}
