import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'QAlice' } }),
}));

import { usePollVoterChecks } from '../../hooks/usePollVoterChecks';
import { resetPollEligibilityCache } from '../../utils/pollEligibility';

const NAMES = Array.from({ length: 12 }, (_, index) => `voter${index}`);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe('usePollVoterChecks', () => {
  beforeEach(() => resetPollEligibilityCache());
  afterEach(() => vi.unstubAllGlobals());

  it('keeps every voter when answers land while others are drawn', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        await new Promise((done) => setTimeout(done, Math.random() * 30));
        const path = decodeURIComponent(url);
        if (path.startsWith('/names/')) {
          return json({ owner: `Q${path.slice(7)}` });
        }
        return json({ level: 3, blocksMinted: 100 });
      })
    );
    const { result, rerender } = renderHook(
      ({ names }) =>
        usePollVoterChecks({ rules: null, weighting: 'minting', names }),
      { initialProps: { names: NAMES.slice(0, 5) } }
    );
    rerender({ names: NAMES.slice(0, 9) });
    rerender({ names: NAMES });
    await waitFor(
      () => expect(Object.keys(result.current.accounts)).toHaveLength(12),
      { timeout: 5_000 }
    );
  });

  it('gives up on a lookup that hangs and tries it again soon', async () => {
    let hang = true;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const path = decodeURIComponent(url);
        if (hang && path === '/names/voter3') {
          return new Promise<Response>((_, fail) => {
            init?.signal?.addEventListener('abort', () =>
              fail(new DOMException('Timed out', 'AbortError'))
            );
          });
        }
        if (path.startsWith('/names/')) {
          return Promise.resolve(json({ owner: `Q${path.slice(7)}` }));
        }
        return Promise.resolve(json({ level: 3, blocksMinted: 100 }));
      })
    );
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() =>
        usePollVoterChecks({
          rules: null,
          weighting: 'minting',
          names: NAMES.slice(0, 5),
        })
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(Object.keys(result.current.accounts)).toHaveLength(4);
      hang = false;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
      expect(Object.keys(result.current.accounts)).toHaveLength(5);
    } finally {
      vi.useRealTimers();
    }
  });
});
