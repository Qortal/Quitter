import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import type { NavigateFunction } from 'react-router-dom';
import {
  TORQ_STANDARD_PATH,
  torqStandardOpenAtom,
} from '../state/global/torqStandard';

/**
 * qortal://APP/Torq/standard opens the Torq Standard guide over Home. The
 * link is replaced by Home at once, so Back never comes back to it.
 */
export function useTorqStandardLink(
  pathname: string,
  navigate: NavigateFunction
) {
  const setOpen = useSetAtom(torqStandardOpenAtom);
  // The router matches /standard/ too.
  const isStandardPath = pathname.replace(/\/+$/, '') === TORQ_STANDARD_PATH;
  useEffect(() => {
    if (!isStandardPath) return;
    setOpen(true);
    navigate('/', { replace: true });
  }, [isStandardPath, navigate, setOpen]);
}
