import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { getDefaultStore } from 'jotai';
import { likeBurstAtom, optimisticLikesAtom } from '../../state/global/likes';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  showError: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

vi.mock('../../utils/postQdn', () => ({
  likePost: vi.fn(),
  unlikePost: vi.fn(),
}));

import { showError, useGlobal } from 'qapp-core';
import { likePost, unlikePost } from '../../utils/postQdn';
import { useToggleLike } from '../../hooks/useToggleLike';

function hubAnswer() {
  let accept: () => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const answer = new Promise<string>((resolve, fail) => {
    accept = () => resolve('like-id');
    reject = fail;
  });
  return { answer, accept, reject };
}

const store = getDefaultStore();

describe('useToggleLike', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.set(optimisticLikesAtom, {});
    store.set(likeBurstAtom, {});
    vi.mocked(useGlobal).mockReturnValue({
      auth: { name: 'alice' },
      identifierOperations: {},
      lists: { addNewResources: vi.fn(), deleteResource: vi.fn() },
    } as never);
  });

  it('shows the like pending at once and solid once Hub answers', async () => {
    const hub = hubAnswer();
    vi.mocked(likePost).mockReturnValueOnce(hub.answer);
    const { result } = renderHook(() => useToggleLike());

    let run: Promise<unknown> = Promise.resolve();
    act(() => {
      run = result.current('post-1', false);
    });
    expect(store.get(optimisticLikesAtom)['post-1']).toMatchObject({
      liked: true,
      pending: true,
    });
    expect(store.get(likeBurstAtom)['post-1']).toBeUndefined();

    await act(async () => {
      hub.accept();
      await run;
    });
    expect(store.get(optimisticLikesAtom)['post-1']).toEqual({
      postId: 'post-1',
      userName: 'alice',
      liked: true,
    });
    expect(store.get(likeBurstAtom)['post-1']).toBe(1);
  });

  it('ignores taps on a heart Hub is still answering for', async () => {
    const hub = hubAnswer();
    vi.mocked(likePost).mockReturnValueOnce(hub.answer);
    const { result } = renderHook(() => useToggleLike());

    let first: Promise<unknown> = Promise.resolve();
    act(() => {
      first = result.current('post-1', false);
    });
    await act(async () => {
      await expect(result.current('post-1', true)).resolves.toBe('busy');
    });
    expect(unlikePost).not.toHaveBeenCalled();

    await act(async () => {
      hub.accept();
      await first;
    });
  });

  it('undoes a declined like without a note', async () => {
    vi.mocked(likePost).mockRejectedValueOnce({
      error: 'User declined request',
    });
    const { result } = renderHook(() => useToggleLike());

    await act(async () => {
      await expect(result.current('post-1', false)).resolves.toBe('declined');
    });
    expect(store.get(optimisticLikesAtom)['post-1']).toBeUndefined();
    expect(showError).not.toHaveBeenCalled();
  });

  it('undoes a failed like with a short note', async () => {
    vi.mocked(likePost).mockRejectedValueOnce(new Error('Upload failed'));
    const { result } = renderHook(() => useToggleLike());

    await act(async () => {
      await expect(result.current('post-1', false)).resolves.toBe('failed');
    });
    expect(store.get(optimisticLikesAtom)['post-1']).toBeUndefined();
    expect(showError).toHaveBeenCalledWith("Couldn't like this post.");
  });

  it('notes a failed unlike and keeps the like', async () => {
    vi.mocked(unlikePost).mockRejectedValueOnce(new Error('Upload failed'));
    const { result } = renderHook(() => useToggleLike());

    await act(async () => {
      await expect(result.current('post-1', true)).resolves.toBe('failed');
    });
    expect(store.get(optimisticLikesAtom)['post-1']).toBeUndefined();
    expect(showError).toHaveBeenCalledWith("Couldn't remove your like.");
  });
});
