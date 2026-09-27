import { describe, expect, it } from 'vitest';
import { commitLikeAfterAccept } from '../../state/global/likes';

describe('commitLikeAfterAccept', () => {
  it('fills the heart only after Hub accepts the like', async () => {
    const order: string[] = [];
    let accept: () => void = () => {};
    const pending = commitLikeAfterAccept({
      wantLiked: true,
      publishLike: () =>
        new Promise<void>((resolve) => {
          accept = () => {
            order.push('accept');
            resolve();
          };
        }),
      publishUnlike: async () => {
        order.push('unlike');
      },
      commit: () => {
        order.push('commit');
      },
    });

    await Promise.resolve();
    expect(order).toEqual([]);
    accept();
    await pending;
    expect(order).toEqual(['accept', 'commit']);
  });

  it('leaves the heart unchanged when the like is declined', async () => {
    const committed: boolean[] = [];
    await expect(
      commitLikeAfterAccept({
        wantLiked: true,
        publishLike: async () => {
          throw new Error('declined');
        },
        publishUnlike: async () => {},
        commit: (liked) => {
          committed.push(liked);
        },
      })
    ).rejects.toThrow('declined');
    expect(committed).toEqual([]);
  });

  it('clears the like before the unlike request is accepted', async () => {
    const order: string[] = [];
    let accept: () => void = () => {};
    const pending = commitLikeAfterAccept({
      wantLiked: false,
      publishLike: async () => {
        order.push('like');
      },
      publishUnlike: () =>
        new Promise<void>((resolve) => {
          accept = () => {
            order.push('accept');
            resolve();
          };
        }),
      commit: (liked) => {
        order.push(liked ? 'liked' : 'unliked');
      },
    });

    await Promise.resolve();
    expect(order).toEqual(['unliked']);
    accept();
    await pending;
    expect(order).toEqual(['unliked', 'accept']);
  });

  it('restores the like when the unlike is declined', async () => {
    const committed: boolean[] = [];
    await expect(
      commitLikeAfterAccept({
        wantLiked: false,
        publishLike: async () => {},
        publishUnlike: async () => {
          throw new Error('declined');
        },
        commit: (liked) => {
          committed.push(liked);
        },
      })
    ).rejects.toThrow('declined');
    expect(committed).toEqual([false, true]);
  });
});
