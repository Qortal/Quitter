import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useRepostCount } from '../../hooks/useRepostCount';
import { makeGlobalMock } from '../../test/qappCoreMock';

describe('useRepostCount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 0 with no reposts', async () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useRepostCount('post-1', 'alice'));

    await waitFor(() =>
      expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalled()
    );
    expect(result.current).toBe(0);
  });

  it('counts unique reposters, excluding the original author', async () => {
    // 'alice' is the original author — should not be counted
    const reposters = [
      { name: 'bob' },
      { name: 'carol' },
      { name: 'alice' }, // original author, excluded
      { name: 'bob' },   // duplicate, counted once via Set
    ];
    const mock = makeGlobalMock({ listResults: reposters });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useRepostCount('post-1', 'alice'));

    await waitFor(() => expect(result.current).toBe(2)); // bob + carol
  });

  it('does not fetch when shouldFetch is false', () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    renderHook(() => useRepostCount('post-1', 'alice', false));

    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('does not fetch when postId is empty', () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    renderHook(() => useRepostCount('', 'alice'));

    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('reuses the cached search when only the original author filter changes', async () => {
    const mock = makeGlobalMock({
      listResults: [{ name: 'bob' }, { name: 'carol' }],
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result, rerender } = renderHook(
      ({ author }: { author: string }) => useRepostCount('post-1', author),
      { initialProps: { author: 'alice' } }
    );

    await waitFor(() => expect(result.current).toBe(2));

    rerender({ author: 'carol' });

    await waitFor(() => expect(result.current).toBe(1));
    expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);
  });
});
