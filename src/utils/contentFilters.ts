export const HIDDEN_POST_MARKER = 'data-torq-hidden-post';

export const MAX_HIDDEN_WORDS = 50;
export const MAX_HIDDEN_WORD_LENGTH = 40;

export function normalizeHiddenWord(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function parseHiddenWordInput(value: string): string[] {
  return value
    .split(',')
    .map(normalizeHiddenWord)
    .filter((word) => word.length > 0 && word.length <= MAX_HIDDEN_WORD_LENGTH);
}

export function addHiddenWords(current: string[], input: string): string[] {
  const next = [...current];
  const seen = new Set(current.map((word) => word.toLowerCase()));

  for (const word of parseHiddenWordInput(input)) {
    const key = word.toLowerCase();
    if (seen.has(key) || next.length >= MAX_HIDDEN_WORDS) continue;
    seen.add(key);
    next.push(word);
  }

  return next;
}

export function removeHiddenWord(current: string[], word: string): string[] {
  const key = word.toLowerCase();
  return current.filter((item) => item.toLowerCase() !== key);
}

export const MAX_HIDDEN_USERS = 100;
export const MAX_HIDDEN_USER_LENGTH = 80;

export function normalizeHiddenUser(value: string): string {
  return value.trim().replace(/^@+/, '').replace(/\s+/g, ' ');
}

export function parseHiddenUserInput(value: string): string[] {
  return value
    .split(',')
    .map(normalizeHiddenUser)
    .filter((name) => name.length > 0 && name.length <= MAX_HIDDEN_USER_LENGTH);
}

export function currentHiddenUserQuery(input: string): string {
  const last = input.split(',').pop() ?? '';
  return normalizeHiddenUser(last);
}

export function stripLastHiddenUserToken(input: string): string {
  const parts = input.split(',');
  parts.pop();
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}

export function addHiddenUsers(current: string[], input: string): string[] {
  const next = [...current];
  const seen = new Set(current.map((name) => name.toLowerCase()));

  for (const name of parseHiddenUserInput(input)) {
    const key = name.toLowerCase();
    if (seen.has(key) || next.length >= MAX_HIDDEN_USERS) continue;
    seen.add(key);
    next.push(name);
  }

  return next;
}

export function removeHiddenUser(current: string[], name: string): string[] {
  const key = normalizeHiddenUser(name).toLowerCase();
  return current.filter(
    (item) => normalizeHiddenUser(item).toLowerCase() !== key
  );
}

export function sameUserName(
  left?: string | null,
  right?: string | null
): boolean {
  const a = normalizeHiddenUser(left || '').toLowerCase();
  const b = normalizeHiddenUser(right || '').toLowerCase();
  return Boolean(a && b && a === b);
}

export function isHiddenUser(
  name: string | undefined | null,
  hiddenUsers: string[]
): boolean {
  if (!name || hiddenUsers.length === 0) return false;
  const key = normalizeHiddenUser(name).toLowerCase();
  if (!key) return false;
  return hiddenUsers.some(
    (user) => normalizeHiddenUser(user).toLowerCase() === key
  );
}

/** One of the names the viewer posts as, such as another name they own. */
export function isOwnName(
  name: string | null | undefined,
  ownNames: readonly (string | null | undefined)[]
): boolean {
  return ownNames.some((own) => sameUserName(name, own));
}

/** Direct reply whose parent author is `userName`, or one of several names. */
export function isReplyUnderUser(
  post: { data?: { location?: { name?: string } } },
  userName?: string | null | readonly (string | null | undefined)[]
): boolean {
  const names = Array.isArray(userName) ? userName : [userName];
  return isOwnName(post.data?.location?.name, names);
}

export function postIsFromHiddenUser(
  post: {
    qortalMetadata?: { name?: string };
    reposterName?: string;
    data?: { name?: string };
  },
  hiddenUsers: string[]
): boolean {
  return (
    isHiddenUser(post.qortalMetadata?.name, hiddenUsers) ||
    isHiddenUser(post.reposterName, hiddenUsers) ||
    isHiddenUser(post.data?.name, hiddenUsers)
  );
}

export function postContainsHiddenWord(
  text: string | undefined | null,
  words: string[]
): boolean {
  if (!text || words.length === 0) return false;

  return words.some((word) => {
    const needle = normalizeHiddenWord(word).toLowerCase();
    if (!needle) return false;
    if (/\s/.test(needle)) {
      return text.toLowerCase().includes(needle);
    }

    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9_])${escaped}([^a-z0-9_]|$)`, 'i').test(text);
  });
}
