/**
 * Posts the reader opened with "Show more". A feed card far from the screen
 * is unmounted (see feedWindow.ts); when it comes back it opens the same way.
 */
const KEEP = 300;
const expanded = new Set<string>();

export function isPostExpanded(postId: string | undefined): boolean {
  return !!postId && expanded.has(postId);
}

export function rememberPostExpanded(
  postId: string | undefined,
  open: boolean
): void {
  if (!postId) return;
  expanded.delete(postId);
  if (!open) return;
  expanded.add(postId);
  if (expanded.size > KEEP) {
    const oldest = expanded.values().next().value;
    if (oldest !== undefined) expanded.delete(oldest);
  }
}

/** Tests: forget every opened post. */
export function resetExpandedPosts(): void {
  expanded.clear();
}
