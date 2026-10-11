import { useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import type { QortalMetadata } from 'qapp-core';
import { refreshRevTray } from './useRevTray';
import { forgetArchivedRev, restoreArchivedRev } from './useUserRevArchive';
import { dropRevAtom } from '../state/global/revs';
import type { RevDocument } from '../utils/revLayers';
import { findRevResources, revResources, type RevRow } from '../utils/revQdn';
import { forgetRev } from '../utils/revReadiness';

/**
 * Deletes one of your Revs, optimistically: it leaves your profile, the top
 * bar and your ring at once, while Hub asks and the delete goes out. If Hub
 * is declined or the delete fails, it comes back. Resolves true once deleted.
 */
export function useDeleteRev() {
  const { lists } = useGlobal();
  const dropRev = useSetAtom(dropRevAtom);
  return useCallback(
    async (row: RevRow, document?: RevDocument | null): Promise<boolean> => {
      forgetArchivedRev(row.identifier);
      dropRev(row.identifier);
      try {
        // Without its document at hand, a search finds what it published.
        // That also covers a Rev whose document no node has any more.
        const resources = document
          ? revResources(document, row.identifier)
          : await findRevResources(
              lists as unknown as Parameters<typeof findRevResources>[0],
              row.name,
              row.identifier
            );
        await lists.deleteResource(resources as unknown as QortalMetadata[]);
        forgetRev(row.identifier);
        showSuccess('Rev deleted');
        return true;
      } catch {
        restoreArchivedRev(row);
        showError("This Rev couldn't be deleted. Try again.");
        return false;
      } finally {
        // Back in the top bar if it is still there; gone for good if not.
        refreshRevTray();
      }
    },
    [lists, dropRev]
  );
}
