export interface GroupInfo {
  groupId: number;
  groupName: string;
  description: string;
  owner: string;
  ownerName: string;
  isOpen: boolean;
  memberCount: number;
}

type CachedGroup = {
  at: number;
  missing: boolean;
  info: GroupInfo | null;
};

const GROUP_TTL_MS = 5 * 60 * 1000;
const MEMBER_TTL_MS = 60 * 1000;
const groupCache = new Map<number, CachedGroup>();
const groupInflight = new Map<number, Promise<GroupInfo | null>>();
const memberCache = new Map<string, { at: number; groupIds: Set<number> }>();
const memberInflight = new Map<string, Promise<Set<number>>>();

function isOpenGroup(data: {
  isOpen?: unknown;
  groupType?: unknown;
}): boolean {
  return (
    data.isOpen === true || data.groupType === 0 || data.groupType === 'OPEN'
  );
}

async function readJson(response: Response): Promise<unknown> {
  return response.json();
}

async function fetchPrimaryName(address: string): Promise<string> {
  if (!address) {
    return '';
  }
  try {
    const response = await fetch(
      `/names/primary/${encodeURIComponent(address)}`
    );
    if (!response.ok) {
      return '';
    }
    const data = (await readJson(response)) as { name?: unknown };
    return typeof data?.name === 'string' ? data.name : '';
  } catch {
    return '';
  }
}

export function groupAvatarUrl(ownerName: string, groupId: number): string {
  return `/arbitrary/THUMBNAIL/${encodeURIComponent(ownerName)}/qortal_group_avatar_${groupId}?async=true`;
}

export async function fetchGroupInfo(
  groupId: number,
  force = false
): Promise<GroupInfo | null> {
  if (!Number.isSafeInteger(groupId) || groupId <= 0) {
    return null;
  }

  const cached = groupCache.get(groupId);
  if (!force && cached && Date.now() - cached.at < GROUP_TTL_MS) {
    return cached.missing ? null : cached.info;
  }
  if (!force && groupInflight.has(groupId)) {
    return groupInflight.get(groupId) || null;
  }

  const request = (async () => {
    try {
      const response = await fetch(`/groups/${groupId}`);
      if (response.status === 404) {
        groupCache.set(groupId, { at: Date.now(), missing: true, info: null });
        return null;
      }
      if (!response.ok) {
        throw new Error('Unable to load group');
      }
      const data = (await readJson(response)) as {
        groupId?: unknown;
        groupName?: unknown;
        name?: unknown;
        description?: unknown;
        groupDescription?: unknown;
        owner?: unknown;
        ownerPrimaryName?: unknown;
        isOpen?: unknown;
        groupType?: unknown;
        memberCount?: unknown;
      };
      const name =
        (typeof data.groupName === 'string' && data.groupName.trim()) ||
        (typeof data.name === 'string' && data.name.trim()) ||
        '';
      if (!name) {
        groupCache.set(groupId, { at: Date.now(), missing: true, info: null });
        return null;
      }
      const owner = typeof data.owner === 'string' ? data.owner : '';
      const ownerName =
        (typeof data.ownerPrimaryName === 'string' && data.ownerPrimaryName) ||
        (await fetchPrimaryName(owner));
      const info: GroupInfo = {
        groupId,
        groupName: name,
        description:
          (typeof data.description === 'string' && data.description) ||
          (typeof data.groupDescription === 'string' &&
            data.groupDescription) ||
          '',
        owner,
        ownerName,
        isOpen: isOpenGroup(data),
        memberCount: Number(data.memberCount) || 0,
      };
      groupCache.set(groupId, { at: Date.now(), missing: false, info });
      return info;
    } catch {
      return cached?.info ?? null;
    } finally {
      groupInflight.delete(groupId);
    }
  })();

  groupInflight.set(groupId, request);
  return request;
}

async function fetchMemberGroupIds(address: string): Promise<Set<number>> {
  const cached = memberCache.get(address);
  if (cached && Date.now() - cached.at < MEMBER_TTL_MS) {
    return cached.groupIds;
  }
  if (memberInflight.has(address)) {
    return memberInflight.get(address) || new Set();
  }

  const request = (async () => {
    try {
      const response = await fetch(
        `/groups/member/${encodeURIComponent(address)}`
      );
      if (!response.ok) {
        return new Set<number>();
      }
      const groups = (await readJson(response)) as Array<{
        groupId?: unknown;
      }>;
      const groupIds = new Set<number>();
      if (Array.isArray(groups)) {
        for (const group of groups) {
          const id = Number(group?.groupId);
          if (Number.isSafeInteger(id) && id > 0) {
            groupIds.add(id);
          }
        }
      }
      memberCache.set(address, { at: Date.now(), groupIds });
      return groupIds;
    } catch {
      return cached?.groupIds ?? new Set<number>();
    } finally {
      memberInflight.delete(address);
    }
  })();

  memberInflight.set(address, request);
  return request;
}

export async function isGroupMember(
  address: string | undefined,
  groupId: number
): Promise<boolean> {
  if (!address) {
    return false;
  }
  const groupIds = await fetchMemberGroupIds(address);
  return groupIds.has(groupId);
}

export function resetGroupMetadataCache() {
  groupCache.clear();
  groupInflight.clear();
  memberCache.clear();
  memberInflight.clear();
}

export function rememberJoinedGroup(address: string | undefined, groupId: number) {
  if (!address) {
    return;
  }
  const cached = memberCache.get(address);
  const groupIds = new Set(cached?.groupIds || []);
  groupIds.add(groupId);
  memberCache.set(address, { at: Date.now(), groupIds });
}
