export type FollowerUnfollow = {
  name: string;
  at: number;
};

export type KnownFollowers = {
  names: string[];
  unfollows: FollowerUnfollow[];
};

const STORAGE_PREFIX = 'torq-known-followers:';
const MAX_UNFOLLOWS = 40;

function cleanNames(names: string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    next.push(trimmed);
  }
  return next;
}

/**
 * Remember who follows this account. The first list is only a baseline.
 * After that, a name that disappears has unfollowed.
 */
export function syncFollowerMemory(
  previous: KnownFollowers | null,
  currentNames: string[],
  noticedAt: number
): KnownFollowers {
  const current = cleanNames(currentNames);
  if (!previous) {
    return { names: current, unfollows: [] };
  }
  const still = new Set(current);
  const unfollows = previous.unfollows.filter((item) => item.name && !still.has(item.name));
  const already = new Set(unfollows.map((item) => item.name));
  for (const name of previous.names) {
    if (!name || still.has(name) || already.has(name)) continue;
    unfollows.push({ name, at: noticedAt });
    already.add(name);
  }
  unfollows.sort((left, right) => right.at - left.at);
  return {
    names: current,
    unfollows: unfollows.slice(0, MAX_UNFOLLOWS),
  };
}

export function readKnownFollowers(viewerName: string): KnownFollowers | null {
  if (!viewerName || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${viewerName}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KnownFollowers;
    if (!parsed || !Array.isArray(parsed.names) || !Array.isArray(parsed.unfollows)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeKnownFollowers(
  viewerName: string,
  memory: KnownFollowers
): void {
  if (!viewerName || typeof localStorage === 'undefined') return;
  localStorage.setItem(`${STORAGE_PREFIX}${viewerName}`, JSON.stringify(memory));
}
