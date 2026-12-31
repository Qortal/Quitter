/** Group member totals include the owner. Subscribers are the other members. */
export function subscribersInGroups(memberCounts: number[]): number {
  return memberCounts.reduce(
    (total, memberCount) => total + Math.max(0, memberCount - 1),
    0
  );
}
