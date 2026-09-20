export interface ReactionUser {
  userName: string;
  timestamp: number;
}

export function collectReactionUsers(
  resources: Array<{
    name?: string;
    created?: number;
    updated?: number;
  }>,
  options?: { excludeName?: string }
): ReactionUser[] {
  const exclude = options?.excludeName;
  const byName = new Map<string, ReactionUser>();

  for (const resource of resources || []) {
    const userName = resource?.name?.trim();
    if (!userName || userName === exclude) continue;

    const timestamp = resource.updated || resource.created || 0;
    const existing = byName.get(userName);
    if (!existing || timestamp > existing.timestamp) {
      byName.set(userName, { userName, timestamp });
    }
  }

  return Array.from(byName.values()).sort((a, b) => b.timestamp - a.timestamp);
}
