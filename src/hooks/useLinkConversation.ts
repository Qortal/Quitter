import { useEffect, useMemo, useState } from 'react';
import type { CarriedConversation } from '../utils/postConversation';
import {
  linkConversation,
  linkConversationNow,
} from '../utils/linkConversation';

/**
 * The conversation a post's links bring in (utils/linkConversation), for a
 * post that names none. Known at once when a link says it; otherwise looked
 * up once the post is near the screen, from the same caches its cards use.
 */
export function useLinkConversation(
  data: unknown,
  enabled: boolean,
  near: boolean
): CarriedConversation | null {
  const now = enabled ? linkConversationNow(data) : null;
  const [found, setFound] = useState<{
    data: unknown;
    thread: CarriedConversation | null;
  } | null>(null);
  const waiting = now === undefined && near;
  useEffect(() => {
    if (!waiting) return undefined;
    let alive = true;
    void linkConversation(data).then((thread) => {
      if (alive) setFound({ data, thread });
    });
    return () => {
      alive = false;
    };
  }, [data, waiting]);
  const thread =
    now !== undefined
      ? now
      : found && found.data === data
        ? found.thread
        : null;
  const subject = thread?.subject ?? '';
  const publisher = thread?.publisher ?? null;
  // The same object while the thread is the same, for the post's memos.
  return useMemo(
    () => (subject ? { subject, publisher } : null),
    [subject, publisher]
  );
}
