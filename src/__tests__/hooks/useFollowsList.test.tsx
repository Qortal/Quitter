import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useFollowsList } from '../../hooks/useFollowsList';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

describe('useFollowsList', () => {
  it('keeps one refetch function across renders', () => {
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: '' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    const { result, rerender } = renderHook(() => useFollowsList(), {
      wrapper: jotaiWrapper(createTestStore()),
    });
    const first = result.current.refetch;

    rerender();

    // The follow handlers, and every feed card with them, depend on this.
    expect(result.current.refetch).toBe(first);
  });

  it('lists only follows published under this exact name', async () => {
    const global = makeGlobalMock({ authName: 'Carol' });
    vi.mocked(useGlobal).mockReturnValue(
      global as unknown as ReturnType<typeof useGlobal>
    );
    const { result } = renderHook(() => useFollowsList(), {
      wrapper: jotaiWrapper(createTestStore()),
    });

    await act(async () => {
      await result.current.refetch();
    });

    // Otherwise Core also returns follows by names containing it, like CarolM.
    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Carol', exactMatchNames: true })
    );
  });
});
