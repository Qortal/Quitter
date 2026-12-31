const GROUP_ID_PATTERN = '[1-9]\\d*';
const JOIN_PATTERN = new RegExp(
  `^qortal://use-group/action-join/groupid-(${GROUP_ID_PATTERN})/?$`,
  'i'
);
const JOIN_LINK_RE = /qortal:\/\/use-group\/action-join\/[^\s<>"']+/gi;

export interface GroupJoinLink {
  url: string;
  groupId: number;
}

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

function readGroupId(value: string): number | null {
  const groupId = Number(value);
  return Number.isSafeInteger(groupId) && groupId > 0 ? groupId : null;
}

export function parseGroupJoinLink(
  input: string | null | undefined
): { groupId: number } | null {
  const link = stripTrailingPunctuation(String(input || '').trim());
  const match = link.match(JOIN_PATTERN);
  if (!match) {
    return null;
  }
  const groupId = readGroupId(match[1]);
  return groupId ? { groupId } : null;
}

export function findGroupJoinLinks(text: string): GroupJoinLink[] {
  const found: GroupJoinLink[] = [];
  const seen = new Set<number>();

  // Where this link ends, not where the same text first appears: a link
  // can be the start of a longer one earlier in the post.
  for (const match of text.matchAll(JOIN_LINK_RE)) {
    const url = stripTrailingPunctuation(match[0]);
    const after = text[match.index + url.length];
    if (after && !/\s/.test(after)) {
      continue;
    }
    const parsed = parseGroupJoinLink(url);
    if (!parsed || seen.has(parsed.groupId)) {
      continue;
    }
    seen.add(parsed.groupId);
    found.push({ url, groupId: parsed.groupId });
  }

  return found;
}

export function isGroupJoinLink(url: string): boolean {
  return parseGroupJoinLink(url) !== null;
}
