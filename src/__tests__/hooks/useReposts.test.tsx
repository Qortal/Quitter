import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useReposts } from '../../hooks/useReposts';
import { makeGlobalMock } from '../../test/qappCoreMock';

describe('useReposts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists unique reposters and excludes the original author', async () => {
    const reposters = [
      { name: 'bob', created: 20 },
      { name: 'carol', created: 10 },
      { name: 'alice', created: 5 },
      { name: 'bob', created: 30 },
    ];
    const mock = makeGlobalMock({ listResults: reposters });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useReposts('post-1', 'alice'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.count).toBe(2);
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'bob',
      'carol',
    ]);
  });

  it('requests a single Core page instead of an unlimited search', async () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    renderHook(() => useReposts('post-1', 'alice'));

    await waitFor(() => {
      expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 20, prefix: true })
      );
    });
  });
});
