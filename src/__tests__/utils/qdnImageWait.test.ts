import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  QDN_IMAGE_UNPUBLISHED_GRACE_MS,
  QDN_IMAGE_WAIT_MS,
  qdnImagePollDelay,
  qdnImageResource,
  waitForQdnImage,
  type QdnImageWaitResult,
} from '../../utils/qdnImageWait';

const meme = {
  service: 'IMAGE',
  name: 'Juan Qortal',
  identifier: 'meme-698fd6808536',
};

/** A node that answers each picture's status from `statusOf`. */
function stubNode(statusOf: (identifier: string) => string) {
  const checked: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    const status = url.match(/\/resource\/status\/IMAGE\/[^/]+\/([^?]+)/);
    if (!status) return { ok: true };
    const identifier = decodeURIComponent(status[1]);
    checked.push(identifier);
    return { ok: true, json: async () => ({ status: statusOf(identifier) }) };
  });
  return checked;
}

describe('qdnImageResource', () => {
  it('reads the meme behind a post’s linked picture', () => {
    expect(
      qdnImageResource('/arbitrary/IMAGE/Juan%20Qortal/meme-698fd6808536')
    ).toEqual(meme);
    expect(
      qdnImageResource('/arbitrary/IMAGE/Juan%20Qortal/meme-1?async=true')
    ).toEqual({ ...meme, identifier: 'meme-1' });
  });

  it('leaves pictures that are not a QDN resource alone', () => {
    expect(qdnImageResource('data:image/webp;base64,UklGRg==')).toBeNull();
    expect(qdnImageResource('blob:https://torq/abc')).toBeNull();
    expect(qdnImageResource('https://example.com/a.png')).toBeNull();
    expect(
      qdnImageResource('/arbitrary/resource/status/IMAGE/ann/meme')
    ).toBeNull();
  });
});

describe('qdnImagePollDelay', () => {
  it('checks soon at first, then every few seconds', () => {
    const delays = Array.from({ length: 10 }, (_, check) =>
      qdnImagePollDelay(check)
    );
    expect(delays[0]).toBe(1_000);
    for (let i = 1; i < delays.length; i += 1) {
      expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]);
    }
    expect(Math.max(...delays)).toBe(8_000);
  });
});

describe('waitForQdnImage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('resolves once the node has fetched the picture', async () => {
    let checks = 0;
    stubNode(() => (++checks < 4 ? 'DOWNLOADING' : 'READY'));

    const wait = waitForQdnImage(meme, {
      signal: new AbortController().signal,
      timeoutMs: QDN_IMAGE_WAIT_MS,
    });
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(wait).resolves.toBe('ready');
    expect(checks).toBe(4);
  });

  it('keeps checking a picture the node has not heard of yet', async () => {
    // The post reached the node before the picture's own transaction.
    let checks = 0;
    stubNode(() => (++checks < 6 ? 'NOT_PUBLISHED' : 'READY'));

    const wait = waitForQdnImage(meme, {
      signal: new AbortController().signal,
      timeoutMs: QDN_IMAGE_WAIT_MS,
    });
    await vi.advanceTimersByTimeAsync(QDN_IMAGE_UNPUBLISHED_GRACE_MS);
    await expect(wait).resolves.toBe('ready');
    expect(checks).toBe(6);
  });

  it('fails a picture still not published once the grace is over', async () => {
    const checked = stubNode(() => 'NOT_PUBLISHED');
    let result: QdnImageWaitResult | undefined;

    void waitForQdnImage(meme, {
      signal: new AbortController().signal,
      timeoutMs: QDN_IMAGE_WAIT_MS,
    }).then((value) => {
      result = value;
    });
    await vi.advanceTimersByTimeAsync(QDN_IMAGE_UNPUBLISHED_GRACE_MS - 1);
    expect(result).toBeUndefined();
    const asked = checked.length;
    expect(asked).toBeGreaterThan(1);

    // The next check after the grace believes the node.
    await vi.advanceTimersByTimeAsync(qdnImagePollDelay(asked - 1));
    expect(result).toBe('failed');
    expect(checked).toHaveLength(asked + 1);
  });

  it('counts the grace from when the picture was first missing', async () => {
    // The card scrolled away and back: a new wait, the same grace.
    stubNode(() => 'NOT_PUBLISHED');
    const wait = waitForQdnImage(meme, {
      signal: new AbortController().signal,
      timeoutMs: QDN_IMAGE_WAIT_MS,
      graceFrom: Date.now() - QDN_IMAGE_UNPUBLISHED_GRACE_MS,
    });
    await vi.advanceTimersByTimeAsync(0);
    await expect(wait).resolves.toBe('failed');
  });

  it('gives up at once on a picture the node will not fetch', async () => {
    const checked = stubNode(() => 'BLOCKED');

    const wait = waitForQdnImage(meme, {
      signal: new AbortController().signal,
      timeoutMs: QDN_IMAGE_WAIT_MS,
    });
    await vi.advanceTimersByTimeAsync(0);
    await expect(wait).resolves.toBe('failed');
    expect(checked).toHaveLength(1);
  });

  it('gives up after its time runs out', async () => {
    stubNode(() => 'MISSING_DATA');

    const wait = waitForQdnImage(meme, {
      signal: new AbortController().signal,
      timeoutMs: 20_000,
    });
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(wait).resolves.toBe('failed');
  });

  it('stops asking the node when the card goes away', async () => {
    const checked = stubNode(() => 'DOWNLOADING');
    const controller = new AbortController();

    const wait = waitForQdnImage(meme, {
      signal: controller.signal,
      timeoutMs: QDN_IMAGE_WAIT_MS,
    });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await expect(wait).resolves.toBe('stopped');
    const asked = checked.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(checked).toHaveLength(asked);
  });

  it('makes room at once when stopped during a slow status check', async () => {
    const checked: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const status = String(input).match(
        /\/resource\/status\/IMAGE\/[^/]+\/([^?]+)/
      );
      if (!status) return Promise.resolve({ ok: true });
      checked.push(decodeURIComponent(status[1]));
      // A node that never answers: only the abort ends the request.
      return new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('The user aborted a request.', 'AbortError'))
        );
      });
    });
    const controllers = Array.from({ length: 5 }, () => new AbortController());
    const waits = controllers.map((controller, index) =>
      waitForQdnImage(
        { ...meme, identifier: `meme-${index}` },
        { signal: controller.signal, timeoutMs: QDN_IMAGE_WAIT_MS }
      )
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(checked).toEqual(['meme-0', 'meme-1', 'meme-2', 'meme-3']);

    controllers[0].abort();
    await expect(waits[0]).resolves.toBe('stopped');
    await vi.advanceTimersByTimeAsync(0);
    expect(checked).toContain('meme-4');

    controllers.forEach((controller) => controller.abort());
    await expect(Promise.all(waits)).resolves.toEqual(Array(5).fill('stopped'));
  });

  it('waits for only a few pictures at once', async () => {
    const checked = stubNode(() => 'DOWNLOADING');
    const controllers = Array.from({ length: 6 }, () => new AbortController());
    const waits = controllers.map((controller, index) =>
      waitForQdnImage(
        { ...meme, identifier: `meme-${index}` },
        { signal: controller.signal, timeoutMs: QDN_IMAGE_WAIT_MS }
      )
    );

    await vi.advanceTimersByTimeAsync(20_000);
    expect(new Set(checked)).toEqual(
      new Set(['meme-0', 'meme-1', 'meme-2', 'meme-3'])
    );

    // One in line that scrolled away never asks; one that waited makes room.
    controllers[5].abort();
    controllers[0].abort();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(checked).toContain('meme-4');
    expect(checked).not.toContain('meme-5');
    await expect(waits[5]).resolves.toBe('stopped');

    controllers.forEach((controller) => controller.abort());
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(Promise.all(waits)).resolves.toEqual(Array(6).fill('stopped'));
  });
});
