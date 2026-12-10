import { lazy, Suspense, useState } from 'react';
import { useAtom } from 'jotai';
import { torqStandardOpenAtom } from '../../state/global/torqStandard';
import { loadTorqStandardDialog } from './loadTorqStandardDialog';

const TorqStandardDialog = lazy(() =>
  loadTorqStandardDialog().then((module) => ({
    default: module.TorqStandardDialog,
  }))
);

/**
 * The one Torq Standard guide, over whatever page is showing. It loads the
 * first time it opens and stays mounted after, so closing it animates.
 */
export function TorqStandardHost() {
  const [open, setOpen] = useAtom(torqStandardOpenAtom);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <TorqStandardDialog open={open} onClose={() => setOpen(false)} />
    </Suspense>
  );
}
