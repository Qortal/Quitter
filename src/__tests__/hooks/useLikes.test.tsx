import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  useListReturn: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal, useListReturn } from 'qapp-core';
import { useLikes } from '../../hooks/useLikes';
import { makeGlobalMock } from '../../test/qappCoreMock';

describe('useLikes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps unique liker names from the like list', async () => {
    const likers = [
      { name: 'carol', created: 10 },
      { name: 'alice', created: 30 },
      { name: 'bob', created: 20 },
    ];
    const mock = makeGlobalMock({ listResults: likers });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(likers as any);

    const { result } = renderHook(() => useLikes('post-1'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.count).toBe(3);
    expect(result.current.likers.map((liker) => liker.userName)).toEqual([
      'alice',
      'bob',
      'carol',
    ]);
  });

  it('keeps the latest timestamp when the same name appears twice', async () => {
    const likers = [
      { name: 'alice', created: 10, updated: 10 },
      { name: 'alice', created: 10, updated: 50 },
    ];
    const mock = makeGlobalMock({ listResults: likers });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(likers as any);

    const { result } = renderHook(() => useLikes('post-1'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.likers).toEqual([
      { userName: 'alice', timestamp: 50 },
    ]);
  });
});
