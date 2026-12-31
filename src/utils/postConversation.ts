/**
 * A post that brings an item's conversation in: its replies are the item's
 * Torq Standard thread (docs/torq-standard-comments.md, section 13), so a
 * reply written in Torq shows in the item's app too, and the other way
 * round. The post names the thread in `conversation`; a Q-Tube video shown
 * as its card brings its conversation without saying so, as cards always
 * did before "Just the video" was a choice.
 */
import { tqc1Subjects } from './tqc1';
import { isQTubeIdentifier } from './qtubeLinks';
import { QTUBE_QDN_SUBJECT } from './qtubeShareLinks';

/** An item's conversation, as a post carries it. */
export interface CarriedConversation {
  /** The item's thread subject (docs, section 2). */
  subject: string;
  /** Who published the item: their hide and pin records count. */
  publisher?: string | null;
}

/** The Q-Tube video a thread is about, for its likes and SuperLikes. */
export interface CarriedQTubeVideo {
  channel: string;
  metadataIdentifier: string;
}

const MAX_SUBJECT_CHARS = 400;

function cleanSubject(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const subject = raw.trim();
  return subject && subject.length <= MAX_SUBJECT_CHARS ? subject : null;
}

type PostVideoLike = {
  name?: unknown;
  identifier?: unknown;
  display?: unknown;
  source?: unknown;
};

/**
 * The conversation a post carries, or null. Only a public first post can:
 * a group post's replies are encrypted, and a reply is in its own post's
 * conversation already.
 */
export function postConversation(data: unknown): CarriedConversation | null {
  if (!data || typeof data !== 'object') return null;
  const post = data as {
    groupId?: unknown;
    location?: unknown;
    conversation?: unknown;
    videos?: unknown;
  };
  if (post.groupId || post.location) return null;
  const named = post.conversation as
    | { subject?: unknown; publisher?: unknown }
    | null
    | undefined;
  if (named && typeof named === 'object') {
    const subject = cleanSubject(named.subject);
    if (subject) {
      const publisher =
        typeof named.publisher === 'string' && named.publisher.trim()
          ? named.publisher.trim()
          : null;
      return { subject, publisher };
    }
  }
  const videos = Array.isArray(post.videos)
    ? (post.videos as PostVideoLike[])
    : [];
  const card = videos.find(
    (video) =>
      video &&
      video.display === 'card' &&
      video.source !== 'rev' &&
      typeof video.name === 'string' &&
      video.name.trim() &&
      typeof video.identifier === 'string' &&
      isQTubeIdentifier(video.identifier)
  );
  if (!card) return null;
  const channel = String(card.name).trim();
  return {
    subject: tqc1Subjects.qdn('DOCUMENT', channel, String(card.identifier)),
    publisher: channel,
  };
}

/** The Q-Tube video a carried thread is about, if it is one. */
export function carriedQTubeVideo(
  conversation: CarriedConversation | null | undefined
): CarriedQTubeVideo | null {
  if (!conversation) return null;
  const match = QTUBE_QDN_SUBJECT.exec(conversation.subject);
  if (!match || match[1] !== 'DOCUMENT' || !isQTubeIdentifier(match[3])) {
    return null;
  }
  return {
    // The subject keeps the name in lower case; the publisher has it as written.
    channel: conversation.publisher || match[2],
    metadataIdentifier: match[3],
  };
}
