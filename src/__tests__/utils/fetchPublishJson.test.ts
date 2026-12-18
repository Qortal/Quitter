import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchPublishJson,
  resetFetchPublishJson,
} from '../../utils/fetchPublishJson';
import {
  buildDescription,
  commentIdentifier,
  nameKey,
  threadKey,
  tqc1Subjects,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import {
  rememberConversationRoot,
  resetTqc1Replies,
  tqc1RepliesUnder,
} from '../../utils/tqc1Replies';

const ref = { name: 'Ann Lee', service: 'DOCUMENT', identifier: 'post-1' };
const meta = { name: 'Ann Lee', identifier: 'post-1', size: 120, created: 5 };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe('fetchPublishJson', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetFetchPublishJson();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reads a Torq Standard comment from its thread, not as a DOCUMENT', async () => {
    const S = await threadKey(
      tqc1Subjects.qdn('DOCUMENT', 'Ann Lee', 'post-1')
    );
    const identifier = commentIdentifier(S, '0', 'c0mment00001');
    const request = vi.fn(async () => [
      {
        name: 'Bo',
        identifier,
        created: 9,
        size: 90,
        metadata: {
          description: buildDescription({
            answersKey: await nameKey('Ann Lee'),
            text: 'Hello from another app',
          }),
        },
      },
    ]);
    vi.stubGlobal('qortalRequest', request);
    resetTqc1Cache();
    resetTqc1Replies();
    rememberConversationRoot('Ann Lee', 'post-1');
    // Threads list their replies before reading them.
    expect(await tqc1RepliesUnder('post-1')).toHaveLength(1);

    const result = await fetchPublishJson({
      name: 'Bo',
      service: 'DOCUMENT',
      identifier,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.resource?.data).toMatchObject({
      text: 'Hello from another app',
      location: { name: 'Ann Lee', identifier: 'post-1' },
    });
  });

  it('downloads the post as plain JSON, not base64', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith('/arbitrary/resources/search')
        ? json([meta])
        : json({ text: 'Hello ✨', images: [] })
    );

    const result = await fetchPublishJson(ref);

    expect(result).toEqual({
      hasResource: true,
      resource: {
        qortalMetadata: meta,
        data: { text: 'Hello ✨', images: [] },
      },
      error: null,
    });
    const urls = fetchMock.mock.calls.map(([url]) => url as string);
    expect(urls[0]).toContain('name=Ann%20Lee');
    expect(urls[0]).toContain('identifier=post-1');
    expect(urls[1]).toBe('/arbitrary/DOCUMENT/Ann%20Lee/post-1');
    expect(urls.some((url) => url.includes('encoding=base64'))).toBe(false);
  });

  it('reads a SubWire article opened as a post as a post holding its link', async () => {
    const article = {
      service: 'DOCUMENT',
      name: 'Qortal Builders',
      identifier: '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-ylRz8o7dIxz31Yu-v1',
    };
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith('/arbitrary/resources/search')
        ? json([{ ...meta, ...article }])
        : json({
            title: 'SubWire',
            subtitle: 'What is in the release',
            content: '## Writing',
            timestamp: 1797532342000,
            name: 'Qortal Builders',
            type: 'article',
          })
    );

    const result = await fetchPublishJson(article);

    // The article's card, not an empty post.
    expect(result.resource?.data).toEqual({
      text: `qortal://APP/SubWire/article/Qortal%20Builders/${article.identifier}`,
      name: 'Qortal Builders',
      timestamp: 1797532342000,
    });
  });

  it('leaves a post with text alone, even under a SubWire-like identifier', async () => {
    const post = { text: 'A post', title: 'Its title' };
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith('/arbitrary/resources/search') ? json([meta]) : json(post)
    );

    const result = await fetchPublishJson({
      ...ref,
      identifier: '7l1NGsWiY0SgPb-post',
    });

    expect(result.resource?.data).toEqual(post);
  });

  it('reads a deleted post (a 32-byte placeholder) or a missing one as gone', async () => {
    fetchMock.mockResolvedValueOnce(json([{ ...meta, size: 32 }]));
    expect(await fetchPublishJson(ref)).toEqual({
      hasResource: false,
      resource: null,
      error: null,
    });
    fetchMock.mockResolvedValueOnce(json([]));
    expect((await fetchPublishJson(ref)).hasResource).toBe(false);
    // Only the two searches: no body was asked for.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('tries a failed download again 10 s later', async () => {
    vi.useFakeTimers();
    let bodies = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/arbitrary/resources/search')) return json([meta]);
      bodies += 1;
      return bodies === 1 ? json({}, 500) : json({ text: 'Back' });
    });

    const pending = fetchPublishJson(ref);
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;

    expect(bodies).toBe(2);
    expect(result.resource?.data).toEqual({ text: 'Back' });
  });

  it('runs at most 12 downloads at once', async () => {
    let open = 0;
    let most = 0;
    const releases: Array<() => void> = [];
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/arbitrary/resources/search')) return json([meta]);
      open += 1;
      most = Math.max(most, open);
      await new Promise<void>((resolve) => releases.push(resolve));
      open -= 1;
      return json({ text: 'ok' });
    });

    const all = Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        fetchPublishJson({ ...ref, identifier: `post-${index}` })
      )
    );
    while (releases.length < 12) await Promise.resolve();
    for (let index = 0; index < 20; index += 1) {
      while (!releases[index]) await Promise.resolve();
      releases[index]();
    }
    const results = await all;

    expect(most).toBe(12);
    expect(results.every((result) => result.hasResource)).toBe(true);
  });
});
