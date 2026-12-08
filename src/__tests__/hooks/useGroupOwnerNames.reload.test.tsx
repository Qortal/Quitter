import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import type { ReactNode } from 'react';
import { useGroupOwnerNames } from '../../hooks/useGroupOwnerNames';
import {
  memberGroupsAtom,
  memberGroupsFailedAtom,
  memberGroupsReloadAtom,
} from '../../state/global/profile';
import { subscriptionsEnabledAtom } from '../../state/global/settings';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { address: 'Qme' } }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useGroupOwnerNames', () => {
  it('marks a failed fetch, and fetches again on Retry', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    const store = createStore();
    store.set(subscriptionsEnabledAtom, true);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
    renderHook(() => useGroupOwnerNames(), { wrapper });

    await waitFor(() => expect(store.get(memberGroupsFailedAtom)).toBe(true));
    expect(store.get(memberGroupsAtom)).toBeNull();

    act(() => store.set(memberGroupsReloadAtom, 1));
    await waitFor(() => expect(store.get(memberGroupsAtom)).toEqual(new Map()));
    expect(store.get(memberGroupsFailedAtom)).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith('/groups/member/Qme');
  });
});
