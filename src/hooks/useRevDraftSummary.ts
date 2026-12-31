import { useEffect, useSyncExternalStore } from 'react';
import {
  getRevDraftSummary,
  loadRevDraftSummary,
  subscribeRevDraftSummaries,
  type RevDraftSummary,
} from '../utils/revDrafts';

/**
 * Whether `name` has an unfinished Rev on this device: null while unknown or
 * when there is none. Reads only the draft's small record, never its files.
 * A store rather than an atom, because the editor's saves can land after it
 * has closed.
 */
export function useRevDraftSummary(
  name: string | null | undefined
): RevDraftSummary | null {
  const summary = useSyncExternalStore(subscribeRevDraftSummaries, () =>
    name ? getRevDraftSummary(name) : null
  );

  useEffect(() => {
    if (name && summary === undefined) void loadRevDraftSummary(name);
  }, [name, summary]);

  return summary ?? null;
}
