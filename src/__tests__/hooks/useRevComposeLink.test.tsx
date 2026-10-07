import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { Provider, createStore } from 'jotai';
import type { ReactNode } from 'react';
import { showError } from 'qapp-core';
import { useRevComposeLink } from '../../hooks/useRevComposeLink';
import { revEditorOpenAtom, revViewerAtom } from '../../state/global/revs';
import {
  REV_COMPOSE_SIGN_IN_WAIT_MS,
  revComposeRequestAtom,
  revEditorSeedAtom,
} from '../../state/global/revCompose';

vi.mock('qapp-core', () => ({ showError: vi.fn() }));

type Props = {
  pathname: string;
  authName: string | null;
  isLoadingUser: boolean;
};

describe('useRevComposeLink', () => {
  let store: ReturnType<typeof createStore>;
  const navigate = vi.fn();

  beforeEach(() => {
    store = createStore();
    navigate.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = (initial: Props) =>
    renderHook((props: Props) => useRevComposeLink({ ...props, navigate }), {
      initialProps: initial,
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>{children}</Provider>
      ),
    });

  it('opens the editor from rev/new and replaces the link with Home', () => {
    setup({ pathname: '/rev/new', authName: 'alice', isLoadingUser: false });
    expect(navigate).toHaveBeenCalledWith('/', { replace: true });
    expect(store.get(revEditorOpenAtom)).toBe(true);
    expect(store.get(revComposeRequestAtom)).toBeNull();
  });

  it('waits for a sign-in in progress', () => {
    const { rerender } = setup({
      pathname: '/rev/new',
      authName: null,
      isLoadingUser: true,
    });
    expect(store.get(revEditorOpenAtom)).toBe(false);
    rerender({ pathname: '/', authName: 'alice', isLoadingUser: false });
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('lands on Home and does nothing without a name', () => {
    setup({ pathname: '/rev/new', authName: null, isLoadingUser: false });
    expect(navigate).toHaveBeenCalledWith('/', { replace: true });
    act(() => {
      vi.advanceTimersByTime(REV_COMPOSE_SIGN_IN_WAIT_MS + 10);
    });
    expect(store.get(revComposeRequestAtom)).toBeNull();
    expect(store.get(revEditorOpenAtom)).toBe(false);
    expect(showError).toHaveBeenCalledWith(
      'Revs need a Qortal name. Sign in with one to post a Rev.'
    );
  });

  it('opens from rev/new/ with a trailing slash too', () => {
    setup({ pathname: '/rev/new/', authName: 'alice', isLoadingUser: false });
    expect(navigate).toHaveBeenCalledWith('/', { replace: true });
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('closes Revs being watched, so none play under the editor', () => {
    store.set(revViewerAtom, {
      people: [{ name: 'bob', revs: [] }],
      fromLink: true,
    });
    store.set(revComposeRequestAtom, { id: 'go-2', file: null });
    setup({
      pathname: '/rev/bob/abc',
      authName: 'alice',
      isLoadingUser: false,
    });
    expect(store.get(revViewerAtom)).toBeNull();
    // A Rev opened from a link had its own address: back to Home.
    expect(navigate).toHaveBeenCalledWith('/', { replace: true });
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('hands a sent file to the editor', () => {
    const photo = new File(['p'], 'sunset.jpg', { type: 'image/jpeg' });
    store.set(revComposeRequestAtom, { id: 'go-1', file: photo });
    setup({ pathname: '/', authName: 'alice', isLoadingUser: false });
    expect(store.get(revEditorSeedAtom)).toBe(photo);
    expect(store.get(revEditorOpenAtom)).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('leaves an open editor open', () => {
    store.set(revEditorOpenAtom, true);
    store.set(revComposeRequestAtom, { id: 'link', file: null });
    setup({ pathname: '/', authName: 'alice', isLoadingUser: false });
    expect(store.get(revEditorOpenAtom)).toBe(true);
    expect(store.get(revComposeRequestAtom)).toBeNull();
    expect(store.get(revEditorSeedAtom)).toBeNull();
  });
});
