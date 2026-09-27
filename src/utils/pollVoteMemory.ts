const STORAGE_PREFIX = 'torq-poll-votes:';

function storageKey(userName: string) {
  return `${STORAGE_PREFIX}${userName.trim().toLowerCase()}`;
}

function readMap(userName: string): Record<string, string> {
  if (!userName.trim() || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey(userName));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const next: Record<string, string> = {};
    for (const [postId, optionId] of Object.entries(parsed)) {
      if (typeof optionId === 'string' && optionId.trim()) {
        next[postId] = optionId;
      }
    }
    return next;
  } catch {
    return {};
  }
}

function writeMap(userName: string, votes: Record<string, string>) {
  if (!userName.trim() || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(storageKey(userName), JSON.stringify(votes));
  } catch {
    // A full browser store should not block voting.
  }
}

export function readStoredPollVote(
  userName: string,
  postId: string
): string | null {
  if (!postId) return null;
  return readMap(userName)[postId] || null;
}

export function writeStoredPollVote(
  userName: string,
  postId: string,
  optionId: string
) {
  if (!userName.trim() || !postId || !optionId.trim()) return;
  const votes = readMap(userName);
  votes[postId] = optionId;
  writeMap(userName, votes);
}

export function clearStoredPollVote(userName: string, postId: string) {
  if (!userName.trim() || !postId) return;
  const votes = readMap(userName);
  if (!votes[postId]) return;
  delete votes[postId];
  writeMap(userName, votes);
}
