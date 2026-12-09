import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useOwnsName } from '../../hooks/useOwnsName';
import { fetchOwnNames } from '../../utils/ownNames';

vi.mock('../../utils/ownNames', () => ({ fetchOwnNames: vi.fn() }));

afterEach(() => {
  vi.mocked(fetchOwnNames).mockReset();
});

describe('useOwnsName', () => {
  it('is true once the node lists the name for the address', async () => {
    vi.mocked(fetchOwnNames).mockResolvedValue(['Simon James', 'Torq']);
    const { result } = renderHook(() => useOwnsName('Qaddress', 'Torq'));
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
    expect(fetchOwnNames).toHaveBeenCalledWith('Qaddress');
  });

  it("is false for another account's names, no account, or an error", async () => {
    vi.mocked(fetchOwnNames).mockResolvedValueOnce(['Simon James']);
    const other = renderHook(() => useOwnsName('Qother', 'Torq'));
    await waitFor(() => expect(fetchOwnNames).toHaveBeenCalledTimes(1));
    expect(other.result.current).toBe(false);

    const signedOut = renderHook(() => useOwnsName(null, 'Torq'));
    expect(signedOut.result.current).toBe(false);
    expect(fetchOwnNames).toHaveBeenCalledTimes(1);

    vi.mocked(fetchOwnNames).mockRejectedValueOnce(new Error('offline'));
    const failing = renderHook(() => useOwnsName('Qaddress', 'Torq'));
    await waitFor(() => expect(fetchOwnNames).toHaveBeenCalledTimes(2));
    expect(failing.result.current).toBe(false);
  });
});
