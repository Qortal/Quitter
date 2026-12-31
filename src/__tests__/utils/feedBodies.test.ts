import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FEED_BODIES_AT_ONCE,
  fetchesBodiesWhenNear,
  holdFeedBodies,
  requestFeedBody,
  resetFeedBodies,
} from '../../utils/feedBodies';
import {
  LIST_POSTS_FEED,
  LIST_POSTS_FEED_FOLLOWING_SUB,
} from '../../constants/qdn';
import { hashtagListName } from '../../utils/hashtagSearch';

const post = {
  service: 'DOCUMENT',
  name: 'Ann',
  identifier: 'q-post-1',
};

/** Lets the promise chain around a fetch settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('feed bodies', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', class {});
  });

  afterEach(() => {
    resetFeedBodies();
    vi.unstubAllGlobals();
  });

  it('waits for the rows of Home, profiles and hashtags', () => {
    for (const listName of [
      LIST_POSTS_FEED,
      LIST_POSTS_FEED_FOLLOWING_SUB,
      'user-posts-Ann',
      'user-replies-Ann',
      'user-group-posts-Ann',
      hashtagListName('#qortal'),
    ]) {
      expect(fetchesBodiesWhenNear(listName)).toBe(true);
    }
    // Lists whose rows don't ask: their bodies come at once, as before.
    expect(fetchesBodiesWhenNear('groups-list')).toBe(false);
    expect(fetchesBodiesWhenNear(`${LIST_POSTS_FEED}-s-1`)).toBe(false);
    expect(fetchesBodiesWhenNear(undefined)).toBe(false);
  });

  it('is what the patched qapp-core asks', () => {
    expect(globalThis.__torqFetchBodiesWhenNear).toBe(holdFeedBodies);
    expect(holdFeedBodies(LIST_POSTS_FEED, vi.fn())).toBe(true);
    expect(holdFeedBodies('groups-list', vi.fn())).toBe(false);
  });

  it("fetches a page's first rows with it, and keeps the rest for their rows", async () => {
    const fetchBody = vi.fn();
    const page = Array.from({ length: 20 }, (_, index) => ({
      ...post,
      identifier: `q-post-${index}`,
    }));

    expect(holdFeedBodies(LIST_POSTS_FEED, fetchBody, page)).toBe(true);
    await settle();
    expect(fetchBody.mock.calls.map(([item]) => item.identifier)).toEqual(
      page.slice(0, FEED_BODIES_AT_ONCE).map((item) => item.identifier)
    );

    requestFeedBody(page[12]);
    await settle();
    expect(fetchBody).toHaveBeenCalledTimes(FEED_BODIES_AT_ONCE + 1);
  });

  it('fetches every body at once where nothing can tell a row is near', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    expect(holdFeedBodies(LIST_POSTS_FEED, vi.fn())).toBe(false);
  });

  it('fetches a body once while it is on its way, and again when asked after', async () => {
    let finish: () => void = () => {};
    const fetchBody = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve))
    );
    holdFeedBodies(LIST_POSTS_FEED, fetchBody);

    requestFeedBody(post);
    // The row went away and came back before its body was in.
    requestFeedBody({ ...post });
    await settle();
    expect(fetchBody).toHaveBeenCalledTimes(1);
    expect(fetchBody).toHaveBeenCalledWith(post);

    finish();
    await settle();
    // qapp-core answers from its cache, or fetches a body that expired.
    requestFeedBody(post);
    await settle();
    expect(fetchBody).toHaveBeenCalledTimes(2);
  });

  it('asks for nothing before a feed has fetched a page', async () => {
    requestFeedBody(post);
    await settle();
    const fetchBody = vi.fn();
    holdFeedBodies(LIST_POSTS_FEED, fetchBody);
    requestFeedBody(undefined);
    await settle();
    expect(fetchBody).not.toHaveBeenCalled();
  });
});
