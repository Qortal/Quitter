import { startTransition, useEffect, useState } from 'react';
import {
  replyPreviewVersionSnapshot,
  subscribeReplyPreviews,
} from './replyThread';

/**
 * The reply preview cache version, picked up as a transition.
 *
 * An open thread stores previews for every reply it loads. A
 * useSyncExternalStore subscription renders synchronously on each change, so
 * the whole thread re-rendered in one blocking task per stored reply. A
 * transition lets React batch those changes and yield to input and paint.
 */
export function useReplyPreviewVersion(): number {
  const [version, setVersion] = useState(replyPreviewVersionSnapshot);
  useEffect(() => {
    const sync = () =>
      startTransition(() => setVersion(replyPreviewVersionSnapshot()));
    // A change between the first render and this subscription.
    sync();
    return subscribeReplyPreviews(sync);
  }, []);
  return version;
}
