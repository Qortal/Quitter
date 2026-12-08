import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../utils/qdnAttachments', () => ({
  qdnArbitraryUrl: (name: string, service: string, identifier: string) =>
    `/arbitrary/${service}/${name}/${identifier}?async=true`,
  waitForQdnResource: vi.fn(async () => true),
  subscribeQdnRepublished: () => () => undefined,
  qdnRepublishStamp: () => 0,
}));

import { NEW_FILE_GRACE_MS, useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { waitForQdnResource } from '../../utils/qdnAttachments';

type WaitOptions = NonNullable<Parameters<typeof waitForQdnResource>[3]>;

function waitOptions(call = 0): WaitOptions {
  return vi.mocked(waitForQdnResource).mock.calls[call][3] as WaitOptions;
}

describe('useQdnImageSrc', () => {
  beforeEach(() => {
    vi.mocked(waitForQdnResource).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads again once the node has fetched a poster it lacked', async () => {
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    const { result } = renderHook(() =>
      useQdnImageSrc('ann', 'IMAGE', 'rev_p')
    );
    expect(result.current.src).toBe('/arbitrary/IMAGE/ann/rev_p?async=true');

    await act(async () => {
      result.current.onError();
    });
    expect(waitForQdnResource).toHaveBeenCalledWith(
      'ann',
      'IMAGE',
      'rev_p',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(result.current.src).toBe(
      '/arbitrary/IMAGE/ann/rev_p?async=true&retry=1'
    );
    expect(result.current.failed).toBe(false);
  });

  it('keeps waiting for a poster published moments ago', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    const { result } = renderHook(() =>
      useQdnImageSrc('ann', 'IMAGE', 'rev_p')
    );
    await act(async () => {
      result.current.onError();
    });

    const { giveUpOn, timeoutMs } = waitOptions();
    const givesUp = giveUpOn as (status: string) => boolean;
    // Its block hasn't confirmed: the node says it isn't published yet.
    expect(givesUp('NOT_PUBLISHED')).toBe(false);
    expect(timeoutMs).toBeGreaterThanOrEqual(NEW_FILE_GRACE_MS);
    vi.advanceTimersByTime(NEW_FILE_GRACE_MS);
    expect(givesUp('NOT_PUBLISHED')).toBe(true);
    expect(givesUp('DOWNLOADING')).toBe(false);
  });

  it('gives up when the poster never arrives', async () => {
    vi.mocked(waitForQdnResource).mockResolvedValue(false);
    const { result } = renderHook(() =>
      useQdnImageSrc('ann', 'IMAGE', 'rev_p')
    );
    await act(async () => {
      result.current.onError();
    });
    expect(result.current.failed).toBe(true);
  });

  it('waits longer before each later try, then stops', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    const { result } = renderHook(() =>
      useQdnImageSrc('ann', 'IMAGE', 'rev_p')
    );

    await act(async () => {
      result.current.onError();
    });
    expect(result.current.src).toContain('retry=1');

    // The second try waits a few seconds after the node says it's ready.
    await act(async () => {
      result.current.onError();
    });
    expect(result.current.src).toContain('retry=1');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(result.current.src).toContain('retry=2');

    for (const ms of [15_000, 40_000]) {
      await act(async () => {
        result.current.onError();
        await vi.advanceTimersByTimeAsync(ms);
      });
    }
    expect(result.current.src).toContain('retry=4');

    await act(async () => {
      result.current.onError();
    });
    expect(waitForQdnResource).toHaveBeenCalledTimes(4);
    expect(result.current.failed).toBe(true);
  });

  it('gives up sooner when asked to load again fewer times', async () => {
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    const { result } = renderHook(() =>
      useQdnImageSrc('ann', 'VIDEO', 'rev_m', { retries: 1 })
    );
    await act(async () => {
      result.current.onError();
    });
    expect(result.current.src).toContain('retry=1');
    expect(result.current.failed).toBe(false);

    await act(async () => {
      result.current.onError();
    });
    expect(waitForQdnResource).toHaveBeenCalledTimes(1);
    expect(result.current.failed).toBe(true);
  });

  it('stops asking about the poster once the image is gone', async () => {
    vi.mocked(waitForQdnResource).mockImplementation(
      () => new Promise<boolean>(() => undefined)
    );
    const { result, unmount } = renderHook(() =>
      useQdnImageSrc('ann', 'IMAGE', 'rev_p')
    );
    await act(async () => {
      result.current.onError();
    });
    const { signal } = waitOptions();
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
