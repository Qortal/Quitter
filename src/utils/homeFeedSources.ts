import {
  followedPostNotificationSearch,
  replyNotificationSearch,
} from './notificationQueries';
import type { QdnSearchParams } from './qdnResourceSearch';

/**
 * Core rejects a names list once the search URL passes about 8KB (HTTP 414).
 * A few hundred follows is enough. Each chunk is its own feed source.
 */
export const HOME_FEED_NAME_CHUNK = 25;

export type HomeFeedSecondarySource = {
  priority: number;
  params: QdnSearchParams;
};

function prefixedNamesSearch(
  identifier: string,
  names: string[]
): QdnSearchParams {
  return followedPostNotificationSearch(identifier, names);
}

export function chunkFollowedNames(
  names: string[],
  size = HOME_FEED_NAME_CHUNK
): string[][] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  const chunks: string[][] = [];
  for (let index = 0; index < unique.length; index += size) {
    chunks.push(unique.slice(index, index + size));
  }
  return chunks;
}

/**
 * Home lists and Hub alerts were not the same search.
 * Following never asked for posts, only replies and reposts from follows.
 * Reply alerts have no names filter, so a reply from someone you do not
 * follow showed up in notifications and not in either home tab.
 */
export function buildHomeFeedSecondarySources(input: {
  feed: 'all' | 'following';
  postPrefix: string;
  replyPrefix: string;
  repostPrefix: string;
  followingNames: string[];
  repliesToNameHash?: string | null;
  /** Private groups with posts; names only for a subscription's owner. */
  groupSources?: { prefix: string; names?: string[] }[];
}): HomeFeedSecondarySource[] {
  const sources: HomeFeedSecondarySource[] = [];
  let priority = 1;
  const push = (params: QdnSearchParams) => {
    sources.push({ priority, params });
    priority += 1;
  };

  const followChunks = chunkFollowedNames(input.followingNames);
  if (input.feed === 'following') {
    for (const names of followChunks) {
      push(prefixedNamesSearch(input.postPrefix, names));
    }
  }
  for (const names of followChunks) {
    push(prefixedNamesSearch(input.replyPrefix, names));
    push(prefixedNamesSearch(input.repostPrefix, names));
  }

  const hash = input.repliesToNameHash?.trim();
  if (hash) {
    push(replyNotificationSearch(input.replyPrefix, hash));
  }

  for (const group of input.groupSources || []) {
    if (!group.prefix) continue;
    if (group.names?.length) {
      push(prefixedNamesSearch(group.prefix, group.names));
      continue;
    }
    push({
      service: 'DOCUMENT',
      identifier: group.prefix,
      prefix: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
  }

  return sources;
}
