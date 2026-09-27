import { describe, expect, it } from 'vitest';
import { deleteUserRepost } from '../../utils/unrepostQdn';

describe('deleteUserRepost', () => {
  it('reports the repost before the Hub delete is accepted', async () => {
    const order: string[] = [];
    let accept: () => void = () => {};
    const pending = deleteUserRepost({
      postIdentifier: 'post-1',
      userName: 'alice',
      identifierOperations: { buildSearchPrefix: async () => 'repost-prefix' },
      lists: { fetchResourcesResultsOnly: async () => [] },
      known: { name: 'alice', identifier: 'repost-1' },
      onFound: () => {
        order.push('found');
      },
      deleteResourceFn: () =>
        new Promise((resolve) => {
          accept = () => {
            order.push('delete');
            resolve(true);
          };
        }),
    });

    await Promise.resolve();
    expect(order).toEqual(['found']);
    accept();
    await pending;
    expect(order).toEqual(['found', 'delete']);
  });

  it('does not delete when the unrepost is declined', async () => {
    const deleted: string[] = [];
    await expect(
      deleteUserRepost({
        postIdentifier: 'post-1',
        userName: 'alice',
        identifierOperations: { buildSearchPrefix: async () => null },
        lists: { fetchResourcesResultsOnly: async () => [] },
        deleteResourceFn: async (resources) => {
          deleted.push(resources[0]?.identifier || '');
          throw new Error('declined');
        },
      })
    ).rejects.toThrow('Could not find your repost.');
    expect(deleted).toEqual([]);
  });
});
