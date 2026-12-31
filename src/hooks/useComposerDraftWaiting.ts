import { useSyncExternalStore } from 'react';
import {
  isComposerDraftWaiting,
  subscribeComposerDrafts,
} from '../utils/composerDrafts';

/** True while a post or reply draft is kept with its composer closed. */
export function useComposerDraftWaiting(key: string | undefined): boolean {
  return useSyncExternalStore(subscribeComposerDrafts, () =>
    key ? isComposerDraftWaiting(key) : false
  );
}
