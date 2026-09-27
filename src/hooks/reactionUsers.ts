export interface ReactionUser {
  userName: string;
  timestamp: number;
}

export function reactionUserNameSet(
  users?: Array<{ userName?: string }> | null
): Set<string> {
  const names = new Set<string>();
  for (const user of users || []) {
    const key = String(user.userName || '').trim().toLowerCase();
    if (key) names.add(key);
  }
  return names;
}

export function reactionSetHas(names: Set<string>, userName?: string): boolean {
  const key = String(userName || '').trim().toLowerCase();
  return Boolean(key && names.has(key));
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
