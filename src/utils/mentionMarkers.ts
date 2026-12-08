import { inlineAppLink } from './appMentions';
import { decodeLinkPart } from './qtubeLinks';

/**
 * The marks a post's or reply's description carries for whoever it concerns.
 * Their notifications, in Torq and in Hub's alerts, search for them:
 * - `~@hash~`     the first person mentioned, by name. A reply skips its
 *                 author and the person it answers, whom `~rply~` tells
 * - `~sl@hash~`   the first person a SuperLike's message mentions that the
 *                 SuperLike itself doesn't already tell
 * - `~qapp@hash~` the first Q-App (or widget) linked, by its owner's address
 * - `~web@hash~`  the first website linked, or a page of it, likewise
 * An app's or website's mark names the account that owns it, so its owner
 * hears of it whichever of their names is in use.
 */
export const personMentionMarker = (hash: string) => `~@${hash}~`;
export const superLikeMentionMarker = (hash: string) => `~sl@${hash}~`;
export const appMentionMarker = (hash: string) => `~qapp@${hash}~`;
export const websiteMentionMarker = (hash: string) => `~web@${hash}~`;

/** Both of an account's marks end with this, so one search finds them. */
export const accountMentionTail = (hash: string) => `@${hash}~`;

/** Which of an account's marks, Q-App and website, a description carries. */
export function accountMentionKinds(
  description: unknown,
  hash: string
): Array<'app' | 'website'> {
  const text = typeof description === 'string' ? description : '';
  const kinds: Array<'app' | 'website'> = [];
  if (text.includes(appMentionMarker(hash))) kinds.push('app');
  if (text.includes(websiteMentionMarker(hash))) kinds.push('website');
  return kinds;
}

// Posts have always marked a mention written these two ways.
const PERSON_MENTIONS = /@\{([^}]+)\}|(?:^|\s)@([a-zA-Z0-9_-]+)(?=\s|$)/g;
const QORTAL_LINK = /qortal:\/\/[^\s<>"']+/gi;
const WEBSITE_PAGE = /^qortal:\/\/WEBSITE\/([^/?#\s]+)/i;

/** The people a text mentions, as `@name` or `@{name}`, in order. */
export function mentionedNames(text: string): string[] {
  const names: string[] = [];
  for (const match of String(text || '').matchAll(PERSON_MENTIONS)) {
    const name = (match[1] || match[2] || '').trim();
    if (name) names.push(name);
  }
  return names;
}

/** The first Q-App (a widget counts) and the first website a text opens. */
export function firstLinkedApps(text: string): {
  app: string;
  website: string;
} {
  let app = '';
  let website = '';
  for (const raw of String(text || '').match(QORTAL_LINK) ?? []) {
    const link = inlineAppLink(raw);
    if (link) {
      if (link.service === 'WEBSITE') website ||= link.name;
      else app ||= link.name;
    } else {
      // A website's pages are its owner's too. A page inside a Q-App, such
      // as a Q-Tube video, is someone else's.
      const page = raw.match(WEBSITE_PAGE);
      if (page) website ||= decodeLinkPart(page[1]).trim();
    }
    if (app && website) break;
  }
  return { app, website };
}

const owners = new Map<string, Promise<string>>();

/** The address that owns a name, or '' when the node can't say. */
export function nameOwner(name: string): Promise<string> {
  const trimmed = String(name || '').trim();
  const key = trimmed.toLowerCase();
  if (!key) return Promise.resolve('');
  const known = owners.get(key);
  if (known) return known;
  const lookup = (async () => {
    try {
      const response = await fetch(`/names/${encodeURIComponent(trimmed)}`);
      if (!response.ok) return '';
      const data = (await response.json()) as { owner?: unknown };
      return typeof data?.owner === 'string' ? data.owner : '';
    } catch {
      return '';
    }
  })();
  owners.set(key, lookup);
  // Only an answer is kept: a lookup that failed is tried again next time.
  void lookup.then((owner) => {
    if (!owner) owners.delete(key);
  });
  return lookup;
}

/** Tests: forget every owner looked up. */
export function resetNameOwners(): void {
  owners.clear();
}

function sameName(a: string, b: string | undefined): boolean {
  return Boolean(b) && a.toLowerCase() === String(b).trim().toLowerCase();
}

/**
 * The marks for a text about to be published, in the order they go in the
 * description. No one is told about their own app or website, and a
 * SuperLike's message or a reply doesn't tell its author, or the person whose
 * post it is on, that they're mentioned: the SuperLike or the reply mark does.
 */
export async function mentionMarkers(
  text: string,
  {
    author,
    hash,
    superLikeOn,
    replyTo,
  }: {
    /** The name publishing the text. */
    author: string;
    hash: (value: string) => Promise<string | null | undefined>;
    /** For a SuperLike's message: the author of the post it is on. */
    superLikeOn?: string;
    /** For a reply with a reply mark: the author of the post it answers. */
    replyTo?: string;
  }
): Promise<string[]> {
  const markers: string[] = [];
  const superLike = superLikeOn !== undefined;
  const told = superLike ? superLikeOn : replyTo;

  const names = mentionedNames(text);
  const person =
    told === undefined
      ? names[0]
      : names.find((name) => !sameName(name, author) && !sameName(name, told));
  if (person) {
    const hashed = await hash(person);
    if (hashed) {
      markers.push(
        superLike ? superLikeMentionMarker(hashed) : personMentionMarker(hashed)
      );
    }
  }

  const { app, website } = firstLinkedApps(text);
  if (app || website) {
    const own = await nameOwner(author);
    const linked: Array<[string, (hash: string) => string]> = [
      [app, appMentionMarker],
      [website, websiteMentionMarker],
    ];
    for (const [name, marker] of linked) {
      if (!name) continue;
      const owner = await nameOwner(name);
      if (!owner || owner === own) continue;
      const hashed = await hash(owner);
      if (hashed) markers.push(marker(hashed));
    }
  }

  return markers;
}

/** The start every Torq identifier shares, cut from a post search prefix. */
export function torqSearchPrefix(postPrefix: string): string {
  const cut = postPrefix.indexOf('-');
  return cut > 0 ? postPrefix.slice(0, cut + 1) : postPrefix;
}
