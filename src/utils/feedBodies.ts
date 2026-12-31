import {
  LIST_POSTS_FEED,
  LIST_POSTS_FEED_FOLLOWING_SUB,
} from '../constants/qdn';
import { checkSnapshotBodies } from './homeSnapshot';

/**
 * Post bodies of a feed, fetched as their rows come near the screen.
 *
 * qapp-core fetched every body of a page as soon as the page's search came
 * back, so a picture post at the bottom was downloaded with the first screen.
 * For the lists below, the patched qapp-core (patchQappFeedRefresh) hands its
 * fetch to `holdFeedBodies` instead, and each row's placeholder, a
 * LoaderItem in a feed window slot, asks for its own body once near.
 */

/** What a list row knows of its post before the body is in. */
export type FeedBodyItem = {
  service?: string;
  name?: string;
  identifier?: string;
};

type FetchBody = (item: FeedBodyItem) => unknown;

declare global {
  // Read by the patched qapp-core.
  var __torqFetchBodiesWhenNear:
    | ((
        listName: unknown,
        fetchBody: FetchBody,
        page?: readonly FeedBodyItem[]
      ) => boolean)
    | undefined;
}

/** Profiles (posts, replies, group posts) and hashtag results. */
const NEAR_LIST_PREFIX =
  /^(user-posts-|user-replies-|user-group-posts-|search-hashtag-)/;

/** Lists whose rows sit in feed window slots: Home, profiles, hashtags. */
export function fetchesBodiesWhenNear(listName: unknown): boolean {
  if (typeof listName !== 'string') return false;
  if (listName === LIST_POSTS_FEED) return true;
  if (listName === LIST_POSTS_FEED_FOLLOWING_SUB) return true;
  return NEAR_LIST_PREFIX.test(listName);
}

// qapp-core's own fetch: it checks its cache first, and stores the body
// where the row reads it. Every list here asks for JSON, so any page's
// fetch serves any row.
let fetchBody: FetchBody | null = null;
/** Bodies asked for and not in yet: a row that comes back asks again. */
const onTheWay = new Set<string>();

/**
 * A page's first rows are fetched with it: they are the top of the feed, or
 * the rows just under the last page, so near anyway, and they needn't wait
 * for a frame to say so.
 */
export const FEED_BODIES_AT_ONCE = 3;

/**
 * Called by qapp-core with a page about to be fetched: true keeps the fetch
 * for the rows to ask. Where nothing can tell a row is near, every body is
 * fetched at once, as before.
 */
export function holdFeedBodies(
  listName: unknown,
  fetch: FetchBody,
  page?: readonly FeedBodyItem[]
): boolean {
  // Bodies shown from the last Home page that this page no longer vouches
  // for are dropped first, so they are fetched again.
  checkSnapshotBodies(listName, page);
  if (typeof IntersectionObserver === 'undefined') return false;
  if (!fetchesBodiesWhenNear(listName)) return false;
  fetchBody = fetch;
  for (const item of page?.slice(0, FEED_BODIES_AT_ONCE) ?? []) {
    requestFeedBody(item);
  }
  return true;
}

/** A row near the screen asks for its post's body. */
export function requestFeedBody(item: FeedBodyItem | undefined): void {
  const fetch = fetchBody;
  if (!fetch || !item?.identifier) return;
  const key = `${item.service}-${item.name}-${item.identifier}`;
  if (onTheWay.has(key)) return;
  onTheWay.add(key);
  void Promise.resolve()
    .then(() => fetch(item))
    .catch(() => undefined)
    .finally(() => onTheWay.delete(key));
}

/** Forgets the fetch and the bodies on their way (tests). */
export function resetFeedBodies(): void {
  fetchBody = null;
  onTheWay.clear();
}

globalThis.__torqFetchBodiesWhenNear = holdFeedBodies;
