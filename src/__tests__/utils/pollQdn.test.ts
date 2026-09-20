import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(async (value: unknown) => btoa(JSON.stringify(value))),
}));

import {
  buildVoteIdentifier,
  collectPublishedPollVotes,
  resolvePublishedVoteOptionId,
  voteOnPoll,
} from '../../utils/pollQdn';

const qortalRequestMock = vi.fn();

describe('pollQdn', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue(true);
    (
      global as unknown as { qortalRequest: typeof qortalRequestMock }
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
});
