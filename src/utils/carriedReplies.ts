/**
 * A reply written in Torq under a post that carries an item's conversation
 * (utils/postConversation), or under one of that conversation's comments,
 * goes into the item's thread as a Torq Standard comment: the item's own app
 * shows it too (docs/torq-standard-comments.md, section 13).
 */
import { carriedReplyTarget } from './tqc1Replies';
import { publishTqc1Comment, type Tqc1Parent } from './tqc1Qdn';
import { mentionedNames } from './mentionMarkers';

/** Mentions and hashtags a comment's description names, as tqc1 allows. */
const MAX_MENTIONS = 3;
const MAX_TAGS = 3;

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Hashtags in a comment, for search: no '#', at most three. */
export function commentHashtags(text: string): string[] {
  const tags = [...text.matchAll(/#([\p{L}\p{N}_]{1,24})/gu)].map((match) =>
    match[1].toLowerCase()
  );
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

/** What a reply holds, as the composer gives it. */
export interface CarriedReplyContent {
  text: string;
  media?: unknown[] | null;
  poll?: unknown;
  quotedPost?: unknown;
}

/**
 * Whether a reply under this post or reply goes into a carried item's
 * thread: it is in such a conversation, and holds only words and links.
 */
export function goesToCarriedThread(
  parentId: string,
  content: CarriedReplyContent
): boolean {
  if (!carriedReplyTarget(parentId)) return false;
  return (
    !content.media?.length &&
    !content.poll &&
    !content.quotedPost &&
    Boolean(content.text.trim())
  );
}

/**
 * Publishes the reply into the carried item's thread and returns its
 * identifier; null when it is an ordinary Torq reply instead. A comment
 * holds words and links only: a reply with pictures, a video, a poll or a
 * quoted post stays a Torq reply.
 */
export async function publishCarriedReply(params: {
  parentId: string;
  userName: string;
  content: CarriedReplyContent;
  /** Tests publish their own way. */
  publish?: (request: Record<string, unknown>) => Promise<unknown>;
}): Promise<string | null> {
  const target = carriedReplyTarget(params.parentId);
  if (!target || !goesToCarriedThread(params.parentId, params.content)) {
    return null;
  }
  const raw = params.content.text.trim();
  // Another app reads `@name`; Torq writes mentions `@{name}` too.
  const text = raw.replace(/@\{([^}]+)\}/g, '@$1');
  const mentions: string[] = [];
  for (const name of mentionedNames(raw)) {
    if (!mentions.some((known) => sameName(known, name))) mentions.push(name);
  }
  const { parent } = target;
  let tqc1Parent: Tqc1Parent | null = null;
  if (parent.kind === 'comment') {
    tqc1Parent = { kind: 'comment', C: parent.C, name: parent.name };
  } else if (parent.kind === 'foreign') {
    tqc1Parent = {
      kind: 'foreign',
      service: parent.service,
      name: parent.name,
      identifier: parent.identifier,
    };
  } else if (
    !(target.publisher && sameName(parent.poster, target.publisher)) &&
    !mentions.some((name) => sameName(name, parent.poster)) &&
    !sameName(parent.poster, params.userName)
  ) {
    // A reply to the post answers the item's publisher; whoever posted the
    // item here is named too, so they hear of replies to their post.
    mentions.unshift(parent.poster);
  }
  const published = await publishTqc1Comment({
    subject: target.subject,
    myName: params.userName,
    text,
    parent: tqc1Parent,
    subjectPublisher: target.publisher,
    mentions: mentions.slice(0, MAX_MENTIONS),
    tags: commentHashtags(text),
    publish: params.publish,
  });
  return published.identifier;
}
