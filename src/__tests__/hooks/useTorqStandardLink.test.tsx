import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { Provider, createStore } from 'jotai';
import type { ReactNode } from 'react';
import { useTorqStandardLink } from '../../hooks/useTorqStandardLink';
import { torqStandardOpenAtom } from '../../state/global/torqStandard';

describe('useTorqStandardLink', () => {
  let store: ReturnType<typeof createStore>;
  const navigate = vi.fn();

  beforeEach(() => {
    store = createStore();
    navigate.mockClear();
  });

  const setup = (pathname: string) =>
    renderHook(() => useTorqStandardLink(pathname, navigate), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>{children}</Provider>
      ),
    });

  it('opens the guide from its link and replaces the link with Home', () => {
    setup('/standard');
    expect(store.get(torqStandardOpenAtom)).toBe(true);
    expect(navigate).toHaveBeenCalledWith('/', { replace: true });
  });

  it('takes the link with a trailing slash', () => {
    setup('/standard/');
    expect(store.get(torqStandardOpenAtom)).toBe(true);
  });

  it('leaves other pages alone', () => {
    setup('/settings');
    expect(store.get(torqStandardOpenAtom)).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
