import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(async (value: unknown) => btoa(JSON.stringify(value))),
}));

import { createAnonVoteKey, decryptAnonVote } from '../../utils/anonPoll';
import {
  buildVoteIdentifier,
  collectPublishedPollVotes,
  GROUP_VOTE_TITLE,
  resolvePublishedVoteOptionId,
  voteOnPoll,
} from '../../utils/pollQdn';

const qortalRequestMock = vi.fn();

describe('pollQdn', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue(true);
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('builds a vote identifier from the vote and post hashes', async () => {
    const identifierOperations = {
      hashString: vi.fn(async (value: string) => `${value}-hash`),
    };
    await expect(
      buildVoteIdentifier('post-1', identifierOperations)
    ).resolves.toBe('vote-hashpost-1-hash');
  });

  it('publishes a vote document for the chosen option', async () => {
    const addNewResources = vi.fn();
    const identifierOperations = {
      hashString: vi.fn(async (value: string) => `${value}-hash`),
    };

    await voteOnPoll(
      'post-1',
      'opt_2',
      identifierOperations,
      'alice',
      addNewResources
    );

    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PUBLISH_QDN_RESOURCE',
        name: 'alice',
        identifier: 'vote-hashpost-1-hash',
        title: 'opt_2',
      })
    );
    expect(addNewResources).toHaveBeenCalled();
  });

  it('does not FETCH vote bodies when reading feed metadata', async () => {
    await expect(
      resolvePublishedVoteOptionId(
        { name: 'bob', identifier: 'vote-1', title: 'opt_2' },
        { fetch: false }
      )
    ).resolves.toBe('opt_2');
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });

  it('skips FETCH when feed metadata has no option id', async () => {
    await expect(
      resolvePublishedVoteOptionId(
        { name: 'bob', identifier: 'vote-1' },
        { fetch: false }
      )
    ).resolves.toBeNull();
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });

  it('reuses a cached FETCH when the same vote body is needed again', async () => {
    qortalRequestMock.mockResolvedValue({ optionId: 'opt_2' });
    await expect(
      resolvePublishedVoteOptionId({ name: 'bob', identifier: 'vote-cache' })
    ).resolves.toBe('opt_2');
    await expect(
      resolvePublishedVoteOptionId({ name: 'bob', identifier: 'vote-cache' })
    ).resolves.toBe('opt_2');
    expect(qortalRequestMock).toHaveBeenCalledTimes(1);
  });

  it('FETCHes the vote document when search metadata has no option id', async () => {
    qortalRequestMock.mockResolvedValue({ optionId: 'opt_2' });
    await expect(
      resolvePublishedVoteOptionId({ name: 'bob', identifier: 'vote-1' })
    ).resolves.toBe('opt_2');
    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FETCH_QDN_RESOURCE',
        name: 'bob',
        identifier: 'vote-1',
      })
    );
  });

  it('reads Core search metadata and FETCHes leftover votes', async () => {
    qortalRequestMock.mockResolvedValueOnce(
      btoa(JSON.stringify({ optionId: 'opt_1' }))
    );
    await expect(
      collectPublishedPollVotes(
        [
          {
            name: 'carol',
            identifier: 'vote-1',
            metadata: { title: 'opt_2' },
            created: 20,
          },
          { name: 'bob', identifier: 'vote-1', created: 10 },
        ],
        { concurrency: 2 }
      )
    ).resolves.toEqual([
      { userName: 'carol', optionId: 'opt_2', timestamp: 20 },
      { userName: 'bob', optionId: 'opt_1', timestamp: 10 },
    ]);
    expect(qortalRequestMock).toHaveBeenCalledTimes(1);
  });

  it('publishes an anon vote without the choice in the title', async () => {
    const voteKey = createAnonVoteKey();
    const addNewResources = vi.fn();
    const identifierOperations = {
      hashString: vi.fn(async (value: string) => `${value}-hash`),
    };

    await voteOnPoll(
      'post-1',
      'opt_2',
      identifierOperations,
      'alice',
      addNewResources,
      voteKey
    );

    const published = qortalRequestMock.mock.calls[0][0] as {
      title: string;
      data64: string;
    };
    const payload = JSON.parse(atob(published.data64)) as {
      optionId?: string;
      box?: string;
    };
    expect(published.title).toBe('anon-vote');
    expect(payload.optionId).toBeUndefined();
    await expect(decryptAnonVote(payload.box || '', voteKey)).resolves.toBe(
      'opt_2'
    );
  });

  it('encrypts a vote when the poll belongs to a group', async () => {
    qortalRequestMock.mockImplementation(async (params: { action: string }) => {
      if (params.action === 'ENCRYPT_QORTAL_GROUP_DATA') return 'cipher-text';
      return true;
    });
    const addNewResources = vi.fn();
    const identifierOperations = {
      hashString: vi.fn(async (value: string) => `${value}-hash`),
    };

    await voteOnPoll(
      'post-1',
      'opt_2',
      identifierOperations,
      'alice',
      addNewResources,
      undefined,
      7
    );

    const encrypt = qortalRequestMock.mock.calls[0][0] as {
      action: string;
      groupId: number;
    };
    const published = qortalRequestMock.mock.calls[1][0] as {
      title: string;
      description: string;
      data64: string;
    };
    const payload = JSON.parse(atob(published.data64)) as {
      optionId?: string;
      groupId?: number;
      encryptedContent?: string;
    };
    expect(encrypt).toEqual(
      expect.objectContaining({
        action: 'ENCRYPT_QORTAL_GROUP_DATA',
        groupId: 7,
      })
    );
    expect(published.title).toBe(GROUP_VOTE_TITLE);
    expect(published.description).toBe(GROUP_VOTE_TITLE);
    expect(payload.optionId).toBeUndefined();
    expect(payload).toEqual({ groupId: 7, encryptedContent: 'cipher-text' });
  });

  it('decrypts a group vote and ignores the public title', async () => {
    qortalRequestMock.mockImplementation(async (params: { action: string }) => {
      if (params.action === 'DECRYPT_QORTAL_GROUP_DATA') {
        return btoa(JSON.stringify({ optionId: 'opt_1' }));
      }
      return null;
    });

    await expect(
      collectPublishedPollVotes(
        [
          {
            name: 'carol',
            data: { groupId: 7, encryptedContent: 'cipher' },
            title: 'opt_9',
            created: 4,
          },
        ],
        { groupId: 7, fetch: false }
      )
    ).resolves.toEqual([
      { userName: 'carol', optionId: 'opt_1', timestamp: 4 },
    ]);
    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DECRYPT_QORTAL_GROUP_DATA',
        groupId: 7,
        base64: 'cipher',
      })
    );
  });

  it('counts only choices that open with the poll key', async () => {
    const voteKey = createAnonVoteKey();
    const { encryptAnonVote } = await import('../../utils/anonPoll');
    const box = await encryptAnonVote('opt_1', voteKey);
    await expect(
      collectPublishedPollVotes(
        [
          {
            name: 'carol',
            data: { anon: 1, box },
            title: 'opt_9',
            created: 5,
          },
          { name: 'bob', title: 'opt_2', created: 6 },
        ],
        { voteKey, fetch: false }
      )
    ).resolves.toEqual([
      { userName: 'carol', optionId: 'opt_1', timestamp: 5 },
    ]);
  });
});
