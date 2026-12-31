export type FollowerUnfollow = {
  name: string;
  at: number;
};

type FollowRow = {
  name?: unknown;
  size?: unknown;
  updated?: unknown;
  created?: unknown;
};

/** The size of a QDN resource published over with nothing, to delete it. */
const DELETED_RESOURCE_SIZE = 32;
const MAX_UNFOLLOWS = 40;

/**
 * Who has unfollowed, from every follow published for a name. Unfollowing
 * publishes over the follow, so its row stays with the time it happened, and
 * following again replaces it.
 */
export function unfollowsFromFollowRows(rows: unknown): FollowerUnfollow[] {
  if (!Array.isArray(rows)) return [];
  const unfollows: FollowerUnfollow[] = [];
  for (const row of rows as FollowRow[]) {
    if (row?.size !== DELETED_RESOURCE_SIZE) continue;
    if (typeof row.name !== 'string' || !row.name) continue;
    const at = Number(row.updated || row.created);
    if (at > 0) unfollows.push({ name: row.name, at });
  }
  return unfollows.sort((a, b) => b.at - a.at).slice(0, MAX_UNFOLLOWS);
}
