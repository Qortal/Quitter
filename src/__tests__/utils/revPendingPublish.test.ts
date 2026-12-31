import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
  objectToBase64: vi.fn(
    async (value: unknown) => `b64:${JSON.stringify(value)}`
  ),
}));

const qortalRequestMock = vi.fn();
(globalThis as { qortalRequest?: unknown }).qortalRequest = qortalRequestMock;

import { ENTITY_REV_REPLY } from '../../constants/qdn';
import {
  invalidateQdnSearchesForIdentifier,
  resetQdnResourceCaches,
} from '../../utils/qdnResourceSearch';
import {
  REV_BATCH_TIMEOUT_MS,
  REV_LIKE_DATA64,
  buildRevBatch,
  publishRevBatch,
  resetRevBatchIdentifiers,
  revLikeIdentifier,
} from '../../utils/revPendingPublish';
import type { PendingRevActions } from '../../state/global/revPending';

vi.mock('../../utils/qdnResourceSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/qdnResourceSearch')>()),
  invalidateQdnSearchesForIdentifier: vi.fn(),
}));

function makeOps() {
  let replies = 0;
  return {
    buildIdentifier: vi.fn(
      async (entity: string, parent: string | null) =>
        `${entity}-${parent}-${++replies}`
    ),
    buildSearchPrefix: vi.fn(
      async (entity: string, parent: string | null) => `${entity}-${parent}-`
    ),
    hashString: vi.fn(async (value: string) => `h(${value})`),
  };
}

const actions: PendingRevActions = {
  likes: {
    'rev-ann': {
      revIdentifier: 'rev-ann',
      revName: 'ann',
      liked: true,
      at: 1,
    },
    'rev-bob': {
      revIdentifier: 'rev-bob',
      revName: 'bob',
      liked: false,
      at: 2,
    },
  },
  reactions: [
    {
      id: 'r1',
      revIdentifier: 'rev-ann',
      revName: 'ann',
      emoji: '🔥',
      at: 3,
    },
  ],
};

describe('Rev likes in one request', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
    resetRevBatchIdentifiers();
    qortalRequestMock.mockReset();
    vi.mocked(invalidateQdnSearchesForIdentifier).mockClear();
  });

  it('holds the same words as a post’s like', () => {
    expect(REV_LIKE_DATA64).toBe(btoa('this post has been liked'));
  });

  it('keys a like the way posts are: hash(like) + hash(Rev)', async () => {
    await expect(revLikeIdentifier(makeOps(), 'rev-ann')).resolves.toBe(
      'h(like)h(rev-ann)'
    );
  });

  it('turns likes, unlikes, and reactions into resources', async () => {
    const batch = await buildRevBatch(actions, {
      userName: 'viewer',
      identifierOperations: makeOps(),
    });
    expect(batch.resources).toEqual([
      {
        name: 'viewer',
        service: 'DOCUMENT',
        identifier: 'h(like)h(rev-ann)',
        data64: REV_LIKE_DATA64,
      },
      {
        name: 'viewer',
        service: 'DOCUMENT',
        identifier: 'h(like)h(rev-bob)',
        // Taking a like back publishes it empty, as deleting does.
        data64: 'RA==',
      },
      expect.objectContaining({
        name: 'viewer',
        service: 'DOCUMENT',
        identifier: `${ENTITY_REV_REPLY}-rev-ann-1`,
        title: 'Rev reply',
        description: '~rplyh(ann)~,~rvrev-ann~',
      }),
    ]);
    expect(batch.likes.map((like) => like.identifier)).toEqual([
      'h(like)h(rev-ann)',
      'h(like)h(rev-bob)',
    ]);
    expect(batch.reactions[0].reply).toMatchObject({
      name: 'viewer',
      revName: 'ann',
      revIdentifier: 'rev-ann',
      text: '🔥',
      createdAt: 3,
    });
  });

  it('asks Qortal once for all of them', async () => {
    const ops = makeOps();
    const batch = await buildRevBatch(actions, {
      userName: 'viewer',
      identifierOperations: ops,
    });
    qortalRequestMock.mockResolvedValue(true);
    await publishRevBatch(batch, ops);
    expect(qortalRequestMock).toHaveBeenCalledTimes(1);
    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
      resources: batch.resources,
    });
    // Like counts and reply lists look again rather than trust old answers.
    expect(invalidateQdnSearchesForIdentifier).toHaveBeenCalledWith(
      'h(like)h(rev-ann)'
    );
    expect(invalidateQdnSearchesForIdentifier).toHaveBeenCalledWith(
      `${ENTITY_REV_REPLY}-rev-ann-`
    );
  });

  it('leaves it all waiting when Qortal is declined', async () => {
    const ops = makeOps();
    const batch = await buildRevBatch(actions, {
      userName: 'viewer',
      identifierOperations: ops,
    });
    qortalRequestMock.mockRejectedValue(new Error('User declined request'));
    await expect(publishRevBatch(batch, ops)).rejects.toThrow('declined');
    expect(invalidateQdnSearchesForIdentifier).not.toHaveBeenCalled();
  });

  it('stops waiting when Qortal never answers', async () => {
    const ops = makeOps();
    const batch = await buildRevBatch(actions, {
      userName: 'viewer',
      identifierOperations: ops,
    });
    vi.useFakeTimers();
    try {
      qortalRequestMock.mockReturnValue(new Promise(() => {}));
      const sent = publishRevBatch(batch, ops);
      const outcome = expect(sent).rejects.toThrow(
        'No answer from Qortal. Try again.'
      );
      await vi.advanceTimersByTimeAsync(REV_BATCH_TIMEOUT_MS);
      await outcome;
      expect(invalidateQdnSearchesForIdentifier).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('publishes a reaction asked for again over the same reply', async () => {
    // Hub can still approve a request Torq stopped waiting for; asking again
    // then mustn't add every reaction a second time.
    const ops = makeOps();
    const first = await buildRevBatch(actions, {
      userName: 'viewer',
      identifierOperations: ops,
    });
    const again = await buildRevBatch(
      {
        ...actions,
        reactions: [
          ...actions.reactions,
          { ...actions.reactions[0], id: 'r2', emoji: '😍', at: 4 },
        ],
      },
      { userName: 'viewer', identifierOperations: ops }
    );
    expect(again.resources[2]).toEqual(first.resources[2]);
    expect(again.reactions[0].reply).toEqual(first.reactions[0].reply);
    // A reaction added since is a reply of its own.
    expect(again.reactions[1].reply.identifier).not.toBe(
      first.reactions[0].reply.identifier
    );
    expect(again.resources[3].identifier).toBe(
      again.reactions[1].reply.identifier
    );
  });

  it('asks nothing for an empty batch', async () => {
    const ops = makeOps();
    const batch = await buildRevBatch(
      { likes: {}, reactions: [] },
      { userName: 'viewer', identifierOperations: ops }
    );
    await publishRevBatch(batch, ops);
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });
});
