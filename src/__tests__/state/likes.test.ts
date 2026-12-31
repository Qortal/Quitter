import { describe, expect, it } from 'vitest';
import {
  likeOptimistically,
  likePending,
  type OptimisticLike,
} from '../../state/global/likes';

type Likes = Record<string, OptimisticLike>;

function likeStore(initial: Likes = {}) {
  let likes = initial;
  return {
    read: () => likes,
    write: (update: (current: Likes) => Likes) => {
      likes = update(likes);
    },
    get: () => likes,
  };
}

function waitForHub() {
  let accept: () => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const answer = new Promise<void>((resolve, fail) => {
    accept = resolve;
    reject = fail;
  });
  return { answer, accept, reject };
}

const isDecline = (error: unknown) =>
  error instanceof Error && error.message === 'User declined request';

describe('likeOptimistically', () => {
  it('shows a like at once as pending and solid once Hub answers', async () => {
    const store = likeStore();
    const hub = waitForHub();
    const run = likeOptimistically({
      postId: 'p1',
      userName: 'Ann',
      wantLiked: true,
      read: store.read,
      write: store.write,
      publish: () => hub.answer,
      isDecline,
    });

    expect(store.get().p1).toEqual({
      postId: 'p1',
      userName: 'Ann',
      liked: true,
      pending: true,
    });
    expect(likePending(store.get(), 'p1')).toBe(true);

    hub.accept();
    await expect(run).resolves.toEqual({ outcome: 'saved' });
    expect(store.get().p1).toEqual({
      postId: 'p1',
      userName: 'Ann',
      liked: true,
    });
  });

  it('ignores another tap while Hub is still answering', async () => {
    const store = likeStore();
    const hub = waitForHub();
    let published = 0;
    const publish = () => {
      published += 1;
      return hub.answer;
    };
    const first = likeOptimistically({
      postId: 'p1',
      userName: 'Ann',
      wantLiked: true,
      read: store.read,
      write: store.write,
      publish,
      isDecline,
    });
    const second = await likeOptimistically({
      postId: 'p1',
      userName: 'Ann',
      wantLiked: false,
      read: store.read,
      write: store.write,
      publish,
      isDecline,
    });

    expect(second).toEqual({ outcome: 'busy' });
    expect(published).toBe(1);
    expect(store.get().p1?.liked).toBe(true);
    hub.accept();
    await first;
  });

  it('undoes a declined like quietly', async () => {
    const store = likeStore();
    const result = await likeOptimistically({
      postId: 'p1',
      userName: 'Ann',
      wantLiked: true,
      read: store.read,
      write: store.write,
      publish: async () => {
        throw new Error('User declined request');
      },
      isDecline,
    });

    expect(result).toEqual({ outcome: 'declined' });
    expect(store.get().p1).toBeUndefined();
  });

  it('undoes a failed like and hands back the error', async () => {
    const store = likeStore();
    const error = new Error('Upload failed');
    const result = await likeOptimistically({
      postId: 'p1',
      userName: 'Ann',
      wantLiked: true,
      read: store.read,
      write: store.write,
      publish: async () => {
        throw error;
      },
      isDecline,
    });

    expect(result).toEqual({ outcome: 'failed', error });
    expect(store.get().p1).toBeUndefined();
  });

  it('brings back the like an unlike was taking away', async () => {
    const saved: OptimisticLike = {
      postId: 'p1',
      userName: 'Ann',
      liked: true,
    };
    const store = likeStore({ p1: saved });
    const hub = waitForHub();
    const run = likeOptimistically({
      postId: 'p1',
      userName: 'Ann',
      wantLiked: false,
      read: store.read,
      write: store.write,
      publish: () => hub.answer,
      isDecline,
    });

    expect(store.get().p1).toMatchObject({ liked: false, pending: true });
    hub.reject(new Error('User declined request'));
    await expect(run).resolves.toEqual({ outcome: 'declined' });
    expect(store.get().p1).toBe(saved);
  });

  it('leaves a like someone else changed meanwhile', async () => {
    const store = likeStore();
    const hub = waitForHub();
    const run = likeOptimistically({
      postId: 'p1',
      userName: 'Ann',
      wantLiked: true,
      read: store.read,
      write: store.write,
      publish: () => hub.answer,
      isDecline,
    });
    const other: OptimisticLike = {
      postId: 'p1',
      userName: 'Ann',
      liked: true,
    };
    store.write((current) => ({ ...current, p1: other }));

    hub.reject(new Error('User declined request'));
    await run;
    expect(store.get().p1).toBe(other);
  });
});
