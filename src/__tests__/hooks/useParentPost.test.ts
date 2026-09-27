import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ lists: {} }),
  usePublish: () => ({ fetchPublish: vi.fn() }),
}));

import { resolveParentPublisherName } from '../../hooks/useParentPost';

describe('resolveParentPublisherName', () => {
  it('uses the stored name', async () => {
    const search = vi.fn();
    await expect(
      resolveParentPublisherName(
        { fetchResourcesResultsOnly: search },
        { name: ' alice ', identifier: 'POST_1' }
      )
    ).resolves.toBe('alice');
    expect(search).not.toHaveBeenCalled();
  });

  it('looks the publisher up when the reply only stored an identifier', async () => {
    const search = vi.fn(async () => [{ name: 'Juan Qortal' }]);
    await expect(
      resolveParentPublisherName(
        { fetchResourcesResultsOnly: search },
        { name: '', identifier: 'POST_1', service: 'DOCUMENT' }
      )
    ).resolves.toBe('Juan Qortal');
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'POST_1',
        prefix: false,
        limit: 1,
      })
    );
  });
});
