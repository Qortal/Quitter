import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const SIG = 'A'.repeat(20) + '1'.repeat(40) + 'b'.repeat(28);

const publishReply = vi.hoisted(() => vi.fn(async () => 'REPLY_ID'));

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(() => ({
    auth: { name: 'bob' },
    identifierOperations: {
      hashString: async (value: string) =>
        `H${value}`.padEnd(14, 'x').slice(0, 14),
    },
    lists: { addNewResources: vi.fn() },
  })),
  usePublish: () => ({ publishMultipleResources: vi.fn() }),
  EnumCollisionStrength: { HIGH: 14 },
}));

vi.mock('../../utils/postQdn', () => ({ publishReply }));

import {
  unfinishedStillCounts,
  usableUnfinished,
  useSendSuperLike,
} from '../../hooks/useSuperLikes';
import { UNFINISHED_SUPER_LIKES_KEY } from '../../state/global/superLikes';
import { createStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { optimisticRepliesAtom } from '../../state/global/optimisticReplies';
import { resetSuperLikeCaches } from '../../utils/superLikes';

const qortalRequest = vi.fn(async (request: { action: string }) =>
  request.action === 'SEND_COIN' ? { signature: SIG } : true
);

function setup() {
  const store = createStore();
  const view = renderHook(() => useSendSuperLike(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

const input = (message: string) => ({
  postId: 'POST_0',
  author: 'dave',
  amount: 5,
  emoji: '🔥',
  message,
});

const actions = () =>
  qortalRequest.mock.calls.map(([request]) => request.action);

beforeEach(() => {
  localStorage.clear();
  resetSuperLikeCaches();
  publishReply.mockClear();
  publishReply.mockImplementation(async () => 'REPLY_ID');
  qortalRequest.mockClear();
  vi.stubGlobal('qortalRequest', qortalRequest);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ owner: 'Qdave' })))
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('useSendSuperLike', () => {
  it('publishes a message as a reply, with the SuperLike in the same approval', async () => {
    const { result, store } = setup();

    await act(() => result.current.send(input('Loved it')));

    expect(actions()).toEqual(['SEND_COIN']);
    expect(publishReply).toHaveBeenCalledTimes(1);
    expect(publishReply).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Loved it',
        userName: 'bob',
        replyToPostIdentifier: 'POST_0',
        replyToPostName: 'dave',
        notifyParent: false,
        extraData: {
          superLike: expect.objectContaining({
            signature: SIG,
            emoji: '🔥',
            amount: 5,
          }),
        },
        alsoPublish: [
          expect.objectContaining({
            service: 'DOCUMENT',
            name: 'bob',
            title: '🔥',
            description: expect.stringContaining(`~sig${SIG}~`),
          }),
        ],
      })
    );
    const [optimistic] = store.get(optimisticRepliesAtom);
    expect(optimistic).toMatchObject({
      parentId: 'POST_0',
      parentName: 'dave',
      userName: 'bob',
      publishedId: 'REPLY_ID',
      superLike: { signature: SIG },
    });
  });

  it('keeps a Rev’s message in the SuperLike, not in a post reply', async () => {
    const { result, store } = setup();

    await act(() =>
      result.current.send({ ...input('Lovely Rev'), asReply: false })
    );

    expect(actions()).toEqual(['SEND_COIN', 'PUBLISH_QDN_RESOURCE']);
    expect(publishReply).not.toHaveBeenCalled();
    expect(store.get(optimisticRepliesAtom)).toEqual([]);
    const publish = qortalRequest.mock.calls[1][0] as unknown as {
      data64: string;
    };
    expect(JSON.parse(atob(publish.data64))).toMatchObject({
      postId: 'POST_0',
      author: 'dave',
      message: 'Lovely Rev',
    });
  });

  it('publishes only the SuperLike when there is no message', async () => {
    const { result, store } = setup();

    await act(() => result.current.send(input('  ')));

    expect(actions()).toEqual(['SEND_COIN', 'PUBLISH_QDN_RESOURCE']);
    expect(publishReply).not.toHaveBeenCalled();
    expect(store.get(optimisticRepliesAtom)).toEqual([]);
  });

  it('keeps the payment when the reply is declined, and never pays twice', async () => {
    const { result, store } = setup();
    publishReply.mockRejectedValueOnce(new Error('User declined request'));

    await act(async () => {
      await expect(result.current.send(input('Loved it'))).rejects.toThrow(
        'User declined request'
      );
    });
    expect(store.get(optimisticRepliesAtom)).toEqual([]);
    expect(result.current.unfinishedByPost.POST_0?.signature).toBe(SIG);

    await act(() => result.current.send(input('Loved it')));
    expect(actions()).toEqual(['SEND_COIN']);
    expect(publishReply).toHaveBeenCalledTimes(2);
    expect(result.current.unfinishedByPost.POST_0).toBeUndefined();
  });

  it('keeps the payment across a reload, and finishes with it even when late', async () => {
    const first = setup();
    publishReply.mockRejectedValueOnce(new Error('User declined request'));
    await act(async () => {
      await expect(
        first.result.current.send(input('Loved it'))
      ).rejects.toThrow();
    });
    const kept = JSON.parse(
      localStorage.getItem(UNFINISHED_SUPER_LIKES_KEY) || '{}'
    );
    expect(kept.POST_0).toMatchObject({
      signature: SIG,
      amount: 5,
      viewer: 'bob',
    });
    first.unmount();

    // Ten minutes later, in a new page: too late to count, still not paid again.
    kept.POST_0.paidAt -= 10 * 60_000;
    localStorage.setItem(UNFINISHED_SUPER_LIKES_KEY, JSON.stringify(kept));
    const { result } = setup();
    expect(result.current.unfinishedByPost.POST_0?.signature).toBe(SIG);
    expect(unfinishedStillCounts(result.current.unfinishedByPost.POST_0!)).toBe(
      false
    );
    await act(() => result.current.send({ ...input('Loved it'), amount: 50 }));
    expect(actions()).toEqual(['SEND_COIN']);
    expect(result.current.unfinishedByPost.POST_0).toBeUndefined();
  });

  it('keeps one name’s payment from another name signed in on this device', () => {
    const paid = {
      postId: 'POST_0',
      author: 'dave',
      signature: SIG,
      amount: 5,
      emoji: '🔥',
      message: '',
      paidAt: 1,
      viewer: 'bob',
    };
    expect(usableUnfinished(paid, 'Bob')).toBe(paid);
    expect(usableUnfinished(paid, 'carol')).toBeUndefined();
    expect(usableUnfinished(undefined, 'bob')).toBeUndefined();
  });

  it('refuses a second send on the post while the first waits for Hub', async () => {
    const { result } = setup();
    let approve: (value: { signature: string }) => void = () => {};
    qortalRequest.mockImplementationOnce(
      () =>
        new Promise<{ signature: string }>((resolve) => {
          approve = resolve;
        })
    );

    let first: Promise<unknown> = Promise.resolve();
    act(() => {
      first = result.current.send(input(''));
    });
    await expect(result.current.send(input(''))).rejects.toThrow(
      'still waiting for Hub'
    );
    // Hub is showing the payment.
    await vi.waitFor(() => expect(qortalRequest).toHaveBeenCalledTimes(1));

    await act(async () => {
      approve({ signature: SIG });
      await first;
    });
    expect(actions()).toEqual(['SEND_COIN', 'PUBLISH_QDN_RESOURCE']);

    // Once Hub has answered, the post can be SuperLiked again.
    await act(() => result.current.send(input('')));
    expect(actions()).toEqual([
      'SEND_COIN',
      'PUBLISH_QDN_RESOURCE',
      'SEND_COIN',
      'PUBLISH_QDN_RESOURCE',
    ]);
  });
});
