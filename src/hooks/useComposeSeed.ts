import { useEffect, useRef } from 'react';
import { useAtom } from 'jotai';
import { composeSeedAtom } from '../state/global/composeSeed';

/**
 * Opens the composer when something asks to start a post with media, and
 * lets go of that media once the composer closes again.
 */
export function useComposeSeed(
  composerOpen: boolean,
  openComposer: () => void
) {
  const [seed, setSeed] = useAtom(composeSeedAtom);
  const openRef = useRef(openComposer);
  openRef.current = openComposer;

  useEffect(() => {
    if (seed) openRef.current();
  }, [seed]);

  // Only a composer that was open and closed lets go. Clearing whenever it
  // is shut would drop the photo in the same pass that opens the composer.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !composerOpen) setSeed(null);
    wasOpen.current = composerOpen;
  }, [composerOpen, setSeed]);

  return seed;
}
