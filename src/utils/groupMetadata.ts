import { waitForQdnResource } from './qdnAttachments';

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

export async function fetchPrimaryName(address: string): Promise<string> {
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

function groupAvatarIdentifier(groupId: number): string {
  return `qortal_group_avatar_${groupId}`;
}

export function groupAvatarUrl(
  ownerName: string,
  groupId: number,
  options: { async?: boolean } = {}
): string {
  const query = options.async === false ? '' : '?async=true';
  return `/arbitrary/THUMBNAIL/${encodeURIComponent(ownerName)}/${groupAvatarIdentifier(groupId)}${query}`;
}

const GROUP_AVATAR_WAIT_MS = 60_000;
/** Core will not serve the avatar in these states, so waiting does not help. */
const GROUP_AVATAR_GIVE_UP = [
  'NOT_PUBLISHED',
  'BLOCKED',
  'UNSUPPORTED',
  'BUILD_FAILED',
];
const avatarWaits = new Map<string, Promise<boolean>>();
const loadedAvatars = new Map<string, string>();
const avatarListeners = new Set<() => void>();

function avatarKey(ownerName: string, groupId: number) {
  return `${ownerName}/${groupId}`;
}

/**
 * Resolve true once the node has downloaded a group's avatar, and false when
 * the group has none. Cards that show the same group share one wait.
 */
export function waitForGroupAvatar(
  ownerName: string,
  groupId: number
): Promise<boolean> {
  const key = avatarKey(ownerName, groupId);
  const pending = avatarWaits.get(key);
  if (pending) return pending;
  const wait = waitForQdnResource(
    ownerName,
    'THUMBNAIL',
    groupAvatarIdentifier(groupId),
    { timeoutMs: GROUP_AVATAR_WAIT_MS, giveUpOn: GROUP_AVATAR_GIVE_UP }
  )
    .catch(() => false)
    .finally(() => {
      if (avatarWaits.get(key) === wait) avatarWaits.delete(key);
    });
  avatarWaits.set(key, wait);
  return wait;
}

/** The URL that showed a group's avatar, so the next card can use it at once. */
export function rememberLoadedGroupAvatar(
  ownerName: string,
  groupId: number,
  src: string
) {
  const key = avatarKey(ownerName, groupId);
  if (loadedAvatars.get(key) === src) return;
  loadedAvatars.set(key, src);
  avatarListeners.forEach((listener) => listener());
}

export function loadedGroupAvatarSrc(
  ownerName?: string,
  groupId?: number
): string | undefined {
  if (!ownerName || !groupId) return undefined;
  return loadedAvatars.get(avatarKey(ownerName, groupId));
}

export function subscribeLoadedGroupAvatars(listener: () => void) {
  avatarListeners.add(listener);
  return () => {
    avatarListeners.delete(listener);
  };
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
  avatarWaits.clear();
  if (loadedAvatars.size > 0) {
    loadedAvatars.clear();
    avatarListeners.forEach((listener) => listener());
  }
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
