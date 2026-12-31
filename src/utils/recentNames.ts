/** How many recently used names the name switcher keeps at the top. */
export const RECENT_NAMES_LIMIT = 5;

/** The recent list with `name` moved to the front. */
export function rememberRecentName(
  recent: readonly string[] | undefined,
  name: string
): string[] {
  return [name, ...(recent || []).filter((item) => item !== name)].slice(
    0,
    RECENT_NAMES_LIMIT
  );
}

/**
 * The account's names with the current one first, then the ones it used
 * last, then the rest in the node's order. Names it no longer owns drop out.
 */
export function orderNamesByRecent(
  names: readonly string[],
  recent: readonly string[] | undefined,
  current?: string | null
): { recent: string[]; rest: string[] } {
  const owned = new Set(names);
  let top = (recent || []).filter((name) => owned.has(name));
  if (current && owned.has(current)) top = rememberRecentName(top, current);
  top = top.slice(0, RECENT_NAMES_LIMIT);
  const picked = new Set(top);
  return { recent: top, rest: names.filter((name) => !picked.has(name)) };
}
