import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// Mock checkNameExists so we control responses without real fetch calls
vi.mock('../../utils/nameValidation', () => ({
  checkNameExists: vi.fn(),
}));

import { checkNameExists } from '../../utils/nameValidation';
import { useNameExists } from '../../hooks/useNameExists';
import { nameValidationCacheAtom, NAME_CACHE_EXPIRY_MS } from '../../state/global/nameValidation';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const mockNameData = {
  name: 'alice',
  reducedName: 'alice',
  owner: '0xABC',
  data: '',
  registered: 1700000000,
  isForSale: false,
};

describe('useNameExists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns nameExists=false and error when name is empty', async () => {
    const store = createTestStore();
    const { result } = renderHook(() => useNameExists(''), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isChecking).toBe(false));
    expect(result.current.nameExists).toBe(false);
    expect(result.current.error).toBe('No name provided');
    expect(checkNameExists).not.toHaveBeenCalled();
  });

  it('calls checkNameExists and returns true when name exists', async () => {
    vi.mocked(checkNameExists).mockResolvedValueOnce({
      exists: true,
      data: mockNameData,
    });

    const store = createTestStore();
    const { result } = renderHook(() => useNameExists('alice'), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isChecking).toBe(false));
    expect(result.current.nameExists).toBe(true);
    expect(result.current.nameData).toEqual(mockNameData);
    expect(result.current.error).toBeNull();
  });

  it('returns nameExists=false when checkNameExists says name does not exist', async () => {
    vi.mocked(checkNameExists).mockResolvedValueOnce({
      exists: false,
      data: null,
      error: 'Name "nobody" is not registered',
    });

    const store = createTestStore();
    const { result } = renderHook(() => useNameExists('nobody'), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isChecking).toBe(false));
    expect(result.current.nameExists).toBe(false);
    expect(result.current.error).toBe('Name "nobody" is not registered');
  });

  it('uses cached result and does not call checkNameExists again', async () => {
    vi.mocked(checkNameExists).mockResolvedValue({
      exists: true,
      data: mockNameData,
    });

    // Pre-seed the cache with a fresh entry
    const freshCache = new Map([
      [
        'alice',
        {
          exists: true,
          data: mockNameData,
          timestamp: Date.now(),
          error: undefined,
        },
      ],
    ]);
    const store = createTestStore([[nameValidationCacheAtom, freshCache]]);

    const { result } = renderHook(() => useNameExists('alice'), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isChecking).toBe(false));
    expect(result.current.nameExists).toBe(true);
    // checkNameExists should NOT have been called because cache was fresh
    expect(checkNameExists).not.toHaveBeenCalled();
  });

  it('starts settled when the name was checked recently', () => {
    const freshCache = new Map([
      [
        'alice',
        {
          exists: true,
          data: mockNameData,
          timestamp: Date.now(),
          error: undefined,
        },
      ],
    ]);
    const store = createTestStore([[nameValidationCacheAtom, freshCache]]);
    const renders: boolean[] = [];

    const { result } = renderHook(
      () => {
        const state = useNameExists('alice');
        renders.push(state.isChecking);
        return state;
      },
      { wrapper: jotaiWrapper(store) }
    );

    // Not even the first render shows the check running.
    expect(renders[0]).toBe(false);
    expect(renders).not.toContain(true);
    expect(result.current.nameExists).toBe(true);
    expect(result.current.nameData).toEqual(mockNameData);
    expect(checkNameExists).not.toHaveBeenCalled();
  });

  it('ignores expired cache and re-fetches from API', async () => {
    vi.mocked(checkNameExists).mockResolvedValueOnce({
      exists: true,
      data: mockNameData,
    });

    // Pre-seed an expired cache entry
    const expiredCache = new Map([
      [
        'alice',
        {
          exists: false,
          data: null,
          timestamp: Date.now() - NAME_CACHE_EXPIRY_MS - 1000,
        },
      ],
    ]);
    const store = createTestStore([[nameValidationCacheAtom, expiredCache]]);

    const { result } = renderHook(() => useNameExists('alice'), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isChecking).toBe(false));
    // Should have re-fetched despite cached (expired) entry saying false
    expect(checkNameExists).toHaveBeenCalledWith('alice');
    expect(result.current.nameExists).toBe(true);
  });

  it('returns nameExists=true (safe default) when checkNameExists throws', async () => {
    vi.mocked(checkNameExists).mockRejectedValueOnce(new Error('Network error'));

    const store = createTestStore();
    const { result } = renderHook(() => useNameExists('alice'), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isChecking).toBe(false));
    expect(result.current.nameExists).toBe(true); // safe fallback
    expect(result.current.error).toBe('Failed to verify name existence');
  });
});
