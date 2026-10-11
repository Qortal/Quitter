import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../utils/qdnAttachments', () => ({
  qdnArbitraryUrl: (name: string, service: string, identifier: string) =>
    `/arbitrary/${service}/${name}/${identifier}?async=true`,
  waitForQdnResource: vi.fn(async () => true),
  subscribeQdnRepublished: () => () => undefined,
  qdnRepublishStamp: () => 0,
}));

import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { waitForQdnResource } from '../../utils/qdnAttachments';

describe('useQdnImageSrc', () => {
  beforeEach(() => {
    vi.mocked(waitForQdnResource).mockReset();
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
      expect.objectContaining({ giveUpOn: ['NOT_PUBLISHED'] })
    );
    expect(result.current.src).toBe(
      '/arbitrary/IMAGE/ann/rev_p?async=true&retry=1'
    );
    expect(result.current.failed).toBe(false);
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

  it('stops after a couple of tries', async () => {
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    const { result } = renderHook(() =>
      useQdnImageSrc('ann', 'IMAGE', 'rev_p')
    );
    for (let i = 0; i < 2; i += 1) {
      await act(async () => {
        result.current.onError();
      });
    }
    await act(async () => {
      result.current.onError();
    });
    expect(waitForQdnResource).toHaveBeenCalledTimes(2);
    expect(result.current.failed).toBe(true);
  });
});
