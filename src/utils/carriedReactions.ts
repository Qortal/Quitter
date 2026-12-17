/**
 * A post that carries a Q-Tube video's conversation counts the video's
 * likes and SuperLikes with its own: one heart, one row of supporters.
 */
import type { ReactionUser } from '../hooks/reactionUsers';
import type { CarriedQTubeVideo } from './postConversation';
import type { QTubeVideoStats } from './qtubeStats';
import type { SuperLikeRecord } from './superLikes';

/** Q-Tube's SuperLikes have no emoji of their own. */
export const QTUBE_SUPERLIKE_EMOJI = '✨';

const lower = (name: string) => name.toLowerCase();

/** Everyone who liked the post or the video, each once. */
export function mergeLikers(
  likers: ReactionUser[],
  qtubeLikers: string[] | null | undefined
): ReactionUser[] {
  if (!qtubeLikers?.length) return likers;
  const seen = new Set(likers.map((liker) => lower(liker.userName)));
  const added: ReactionUser[] = [];
  for (const name of qtubeLikers) {
    if (!name || seen.has(lower(name))) continue;
    seen.add(lower(name));
    added.push({ userName: name, timestamp: 0 });
  }
  return added.length ? [...likers, ...added] : likers;
}

/**
 * The post's likes and the video's, someone who did both counted once.
 * Q-Tube's count can be more than the names read, so it is the base.
 */
export function mergedLikeCount(
  likers: ReactionUser[],
  likeCount: number,
  stats: Pick<QTubeVideoStats, 'likes' | 'likers'> | null
): number {
  if (!stats) return likeCount;
  const onQTube = new Set(stats.likers.map(lower));
  const torqOnly = likers.filter(
    (liker) => !onQTube.has(lower(liker.userName))
  ).length;
  return stats.likes + torqOnly;
}

/** The video's SuperLikes in the shape of the post's, for one row. */
export function qtubeSuperLikeRecords(
  stats: Pick<QTubeVideoStats, 'superLikers'> | null,
  video: CarriedQTubeVideo | null
): SuperLikeRecord[] {
  if (!stats || !video) return [];
  return stats.superLikers.map((like, index) => ({
    name: like.name,
    // Your own, sent a moment ago, has no identifier yet.
    identifier: like.identifier || `pending-qtube-${index}`,
    postId: video.metadataIdentifier,
    author: video.channel,
    signature: '',
    emoji: QTUBE_SUPERLIKE_EMOJI,
    created: like.created ?? 0,
    amount: like.amount,
    ...(like.message !== undefined ? { message: like.message } : {}),
  }));
}

/** A Q-Tube SuperLike shown as a reply: its amount and who it paid. */
export function readBroughtSuperLike(
  data: unknown
): { amount: number; to: string } | null {
  const raw = (data as { qtubeSuperLike?: unknown } | null)?.qtubeSuperLike;
  if (!raw || typeof raw !== 'object') return null;
  const { amount, to } = raw as { amount?: unknown; to?: unknown };
  return {
    amount: typeof amount === 'number' && Number.isFinite(amount) ? amount : 0,
    to: typeof to === 'string' ? to : '',
  };
}

const MAX_APP_CHARS = 24;

/** The app another app's comment says it was written in; null for Torq's. */
export function writtenInApp(data: unknown): string | null {
  const raw = (data as { app?: unknown } | null)?.app;
  if (typeof raw !== 'string') return null;
  const app = raw.trim().slice(0, MAX_APP_CHARS);
  return app && app.toLowerCase() !== 'torq' ? app : null;
}

const MAX_APP_LINK_CHARS = 600;

/**
 * The link that opens that comment where it was written, in its app: only
 * a `qortal://APP/` link, so the label never opens anything else.
 */
export function writtenInAppLink(data: unknown): string | null {
  const raw = (data as { appLink?: unknown } | null)?.appLink;
  if (typeof raw !== 'string') return null;
  const link = raw.trim();
  return link.length <= MAX_APP_LINK_CHARS &&
    /^qortal:\/\/APP\/[^\s/]+(?:\/\S*)?$/.test(link)
    ? link
    : null;
}
