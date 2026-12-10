import { useEffect, useState } from 'react';
import { FriendlyError } from '../utils/friendlyError';
import {
  KEY_NOT_YOURS,
  NO_KEY,
  encryptForGroup,
} from '../utils/groupEncryption';

/** Hub keeps a group's key for 20 minutes; a pass is trusted a while too. */
const PASS_MS = 10 * 60_000;
const passed = new Map<number, number>();

/** Only these mean posting can't work. Anything else may pass on a retry. */
const BLOCKING = new Set([NO_KEY, KEY_NOT_YOURS]);

/**
 * Why this account can't encrypt to the group, or null when it can (or the
 * check itself failed for some other reason). Encrypts two bytes, so Hub
 * opens and caches the group's key, as the real post would.
 */
export async function groupKeyProblem(groupId: number): Promise<string | null> {
  const at = passed.get(groupId);
  if (at && Date.now() - at < PASS_MS) return null;
  try {
    await encryptForGroup(groupId, btoa('{}'));
    passed.set(groupId, Date.now());
    return null;
  } catch (error) {
    if (error instanceof FriendlyError && BLOCKING.has(error.message)) {
      return error.message;
    }
    return null;
  }
}

/** Forget passes, as on an account switch or in tests. */
export function resetGroupKeyChecks() {
  passed.clear();
}

/**
 * Checks, once a group is picked, that Hub can encrypt to it for this
 * account, so a post isn't written only to fail at Publish.
 */
export function useGroupKeyCheck(groupId?: number): string | null {
  const [problem, setProblem] = useState<{
    groupId: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    void groupKeyProblem(groupId).then((message) => {
      if (cancelled) return;
      setProblem(message ? { groupId, message } : null);
    });
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  return problem && problem.groupId === groupId ? problem.message : null;
}
