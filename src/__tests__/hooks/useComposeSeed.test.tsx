import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { Provider, createStore } from 'jotai';
import { useComposeSeed } from '../../hooks/useComposeSeed';
import { composeSeedAtom } from '../../state/global/composeSeed';

const photo = {
  type: 'image' as const,
  file: new File(['x'], 'cat.png', { type: 'image/png' }),
  preview: 'blob:cat',
};

describe('useComposeSeed', () => {
  it('opens the composer with the photo and keeps it until the composer closes', () => {
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(Provider, { store }, children);
    const openComposer = vi.fn();
    const { result, rerender } = renderHook(
      ({ open }: { open: boolean }) => useComposeSeed(open, openComposer),
      { wrapper, initialProps: { open: false } }
    );

    act(() => {
      store.set(composeSeedAtom, { media: [photo] });
    });
    expect(openComposer).toHaveBeenCalledTimes(1);
    // Still shut in this pass: the photo must survive until it opens.
    expect(result.current?.media).toEqual([photo]);

    rerender({ open: true });
    expect(result.current?.media).toEqual([photo]);

    rerender({ open: false });
    expect(result.current).toBeNull();
    expect(store.get(composeSeedAtom)).toBeNull();
  });
});
