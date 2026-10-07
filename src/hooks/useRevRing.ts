import { useCallback, useMemo } from 'react';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { selectAtom } from 'jotai/utils';
import {
  revTrayAtom,
  revViewerAtom,
  type RevViewerRequest,
} from '../state/global/revs';
import { revsHiddenAtom } from '../state/global/settings';
import { ringFor, type RevRingState } from '../utils/revTray';

/**
 * Just the ring for an avatar: "new", "seen", or none. Each avatar
 * re-renders only when its own ring changes, not for every Rev.
 */
export function useRevRingState(name: string | undefined): RevRingState {
  const revsHidden = useAtomValue(revsHiddenAtom);
  const ringAtom = useMemo(
    () => selectAtom(revTrayAtom, (tray) => ringFor(tray, name)),
    [name]
  );
  const ring = useAtomValue(ringAtom);
  return revsHidden ? undefined : ring;
}

/** The Rev ring for an avatar, and a way to play that person's Revs. */
export function useRevRing(name: string | undefined): {
  ring: RevRingState;
  /**
   * Plays their Revs, growing out of `origin` (the avatar's centre) when
   * given. False when they have none ready.
   */
  open: (origin?: RevViewerRequest['origin']) => boolean;
} {
  const ring = useRevRingState(name);
  const store = useStore();
  const openViewer = useSetAtom(revViewerAtom);

  const open = useCallback(
    (origin?: RevViewerRequest['origin']) => {
      if (!name || store.get(revsHiddenAtom)) return false;
      const tray = store.get(revTrayAtom);
      const user =
        tray.own?.name === name
          ? tray.own
          : tray.others.find((other) => other.name === name);
      if (!user?.revs.length) return false;
      openViewer({ people: [{ name: user.name, revs: user.revs }], origin });
      return true;
    },
    [name, store, openViewer]
  );

  return { ring, open };
}
