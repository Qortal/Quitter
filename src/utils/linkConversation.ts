/**
 * A link to an item with a Torq Standard thread brings that thread into the
 * post it is in: the post's replies are the item's comments, so a reply
 * written in Torq shows in the item's own app and the other way round. That
 * is the point of the standard, so a post needs nothing more than the link.
 *
 * A post that names its conversation (`conversation`, utils/postConversation)
 * keeps it, and `conversation: null` says its writer left the comments out.
 * Any other public first post carries the thread of the first link in its
 * text that has one: a public SubWire article, a Q-Tube or Subscreen film,
 * series or playlist, or another app's card whose manifest names comments.
 * A Q-Tube video's link is left to the post's video, whose "Just the video"
 * keeps its comments on Q-Tube, and a link shown as plain text has no card.
 */
import type { CarriedConversation } from './postConversation';
import { isPlainQortalLink } from './plainQortalLinks';
import { parseQTubeLink } from './qtubeLinks';
import {
  parseQTubeShareLink,
  qtubeShareSubject,
  subscreenTitleLink,
} from './qtubeShareLinks';
import { fetchSubwireArticle, parseSubwireArticleLink } from './subwireLinks';
import { loadEmbedCard, parseAppLink } from './tqe1';
import { tqc1Subjects } from './tqc1';

const QORTAL_LINK_RE = /qortal:\/\/[^\s<>"'`]+/gi;

/** Apps whose links are posts here, never items with comments of their own. */
const OWN_APPS = new Set(['torq', 'quitter']);

function stripTrailing(url: string): string {
  return url.replace(/[.,;:!?)\]]+$/, '');
}

type PostLike = {
  text?: unknown;
  plainLinks?: unknown;
  conversation?: unknown;
  groupId?: unknown;
  location?: unknown;
  repostMetadata?: unknown;
};

/**
 * Whether a post may take its conversation from its links: a public first
 * post that names none and wasn't told to leave the comments out.
 */
export function mayCarryLinkConversation(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const post = data as PostLike;
  if (post.groupId || post.location || post.repostMetadata) return false;
  if (typeof post.text !== 'string') return false;
  return !('conversation' in post);
}

/** The post's qortal:// links in the order they are written, each once. */
export function conversationLinks(data: unknown): string[] {
  if (!mayCarryLinkConversation(data)) return [];
  const post = data as PostLike;
  const plainLinks = Array.isArray(post.plainLinks)
    ? (post.plainLinks as string[])
    : null;
  const seen = new Set<string>();
  const links: string[] = [];
  for (const match of String(post.text).matchAll(QORTAL_LINK_RE)) {
    const url = stripTrailing(match[0]);
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (isPlainQortalLink(url, plainLinks)) continue;
    links.push(url);
  }
  return links;
}

/** A link's thread when the link alone says it, without a fetch. */
function threadNow(url: string): CarriedConversation | null | undefined {
  const share = subscreenTitleLink(url) ?? parseQTubeShareLink(url);
  if (share) {
    const thread = qtubeShareSubject(share);
    return thread
      ? { subject: thread.subject, publisher: thread.publisher }
      : null;
  }
  // A Q-Tube video's comments come with the post's video card, by choice.
  if (parseQTubeLink(url)) return null;
  return undefined;
}

/** Looks up what a link's thread is; null when it has none. */
async function threadOf(url: string): Promise<CarriedConversation | null> {
  const now = threadNow(url);
  if (now !== undefined) return now;
  const article = parseSubwireArticleLink(url);
  if (article) {
    // A group article has no comments: comments are public.
    const preview = await fetchSubwireArticle(article).catch(() => null);
    if (!preview || preview.groupId !== null) return null;
    return {
      subject: tqc1Subjects.qdn('DOCUMENT', article.name, article.identifier),
      publisher: article.name,
    };
  }
  const app = parseAppLink(url);
  if (!app || OWN_APPS.has(app.app.toLowerCase())) return null;
  const embed = await loadEmbedCard(url).catch(() => null);
  const comments = embed?.comments;
  if (!comments?.subject) return null;
  return {
    subject: comments.subject,
    publisher: comments.subjectPublisher ?? null,
  };
}

/**
 * The thread a post's links bring in, when the first link with one needs
 * no fetch to say so; undefined when a fetch must decide.
 */
export function linkConversationNow(
  data: unknown
): CarriedConversation | null | undefined {
  for (const url of conversationLinks(data)) {
    const now = threadNow(url);
    if (now === undefined) return undefined;
    if (now) return now;
  }
  return null;
}

/** The thread a post's links bring in: the first link that has one. */
export async function linkConversation(
  data: unknown
): Promise<CarriedConversation | null> {
  for (const url of conversationLinks(data)) {
    const thread = await threadOf(url);
    if (thread) return thread;
  }
  return null;
}
