import { afterEach, describe, expect, it } from 'vitest';
import { HIDDEN_USERS_STORAGE_KEY } from '../../state/global/settings';
import {
  feedSearchHidesPublishers,
  includingHiddenPublishers,
  installHiddenPublisherListFilter,
  newPostPreviewNames,
  omitHiddenFromResourceList,
  resetRevealedHiddenPublishers,
  revealHiddenPublisher,
  searchOmittingHiddenPublishers,
} from '../../utils/hiddenFeed';

const feedSearch = {
  action: 'SEARCH_QDN_RESOURCES',
  identifier: 'appHash-postHash-rootHash-',
  service: 'DOCUMENT',
  prefix: true,
};

describe('hidden feed search', () => {
  afterEach(() => {
    localStorage.removeItem(HIDDEN_USERS_STORAGE_KEY);
    resetRevealedHiddenPublishers();
  });

  it('reads hidden names saved on this device before the feed searches', async () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['Bob']));
    const original = async () => [
      { name: 'Bob', identifier: 'POST_1', created: 30 },
      { name: 'alice', identifier: 'POST_2', created: 20 },
    ];

    const result = await searchOmittingHiddenPublishers(original, feedSearch);

    expect(result).toEqual([
      { name: 'alice', identifier: 'POST_2', created: 20 },
    ]);
  });

  it('keeps likes, follows, and mention searches', () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['bob']));
    expect(
      feedSearchHidesPublishers({ identifier: 'likehashposthash' })
    ).toBe(false);
    expect(
      feedSearchHidesPublishers({
        identifier: feedSearch.identifier,
        description: '~@alice~',
      })
    ).toBe(false);
  });

  it('leaves a named profile search intact so that visit can still open', () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['bob']));
    expect(
      feedSearchHidesPublishers({
        identifier: feedSearch.identifier,
        name: 'bob',
      })
    ).toBe(false);
    expect(
      omitHiddenFromResourceList(
        { name: 'bob', identifier: feedSearch.identifier },
        [{ name: 'bob', identifier: 'POST_1' }]
      )
    ).toEqual([{ name: 'bob', identifier: 'POST_1' }]);
  });

  it('drops hidden accounts from the home list before a skeleton can render', async () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['bob']));
    const fetchResourcesWithPriority = async () => [
      { name: 'bob', identifier: 'POST_1' },
      { name: 'alice', identifier: 'POST_2' },
    ];
    const lists = { fetchResourcesWithPriority };
    installHiddenPublisherListFilter(lists);
    const wrapped = lists.fetchResourcesWithPriority;
    installHiddenPublisherListFilter(lists);

    const result = await lists.fetchResourcesWithPriority({
      service: 'DOCUMENT',
      identifier: feedSearch.identifier,
      limit: 20,
    });

    expect(lists.fetchResourcesWithPriority).toBe(wrapped);
    expect(result).toEqual([{ name: 'alice', identifier: 'POST_2' }]);
  });

  it('still omits hidden publishers when a reply search starts during the feed search', async () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['bob']));
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = async () => {
      void includingHiddenPublishers(() => hold);
      await Promise.resolve();
      return [
        { name: 'bob', identifier: 'POST_1', created: 30 },
        { name: 'alice', identifier: 'POST_2', created: 20 },
      ];
    };

    const result = await searchOmittingHiddenPublishers(original, feedSearch);
    release();

    expect(result).toEqual([
      { name: 'alice', identifier: 'POST_2', created: 20 },
    ]);
  });

  it('keeps a hidden profile open for this visit', async () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['bob']));
    revealHiddenPublisher('bob');
    const original = async () => [{ name: 'bob', identifier: 'POST_1', created: 10 }];

    const result = await searchOmittingHiddenPublishers(original, {
      ...feedSearch,
      name: 'bob',
    });

    expect(result).toEqual([{ name: 'bob', identifier: 'POST_1', created: 10 }]);
  });

  it('keeps replies loaded for a conversation', async () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['bob']));
    const original = async () => [{ name: 'bob', identifier: 'REPLY_1', created: 10 }];

    const result = await includingHiddenPublishers(() =>
      searchOmittingHiddenPublishers(original, feedSearch)
    );

    expect(result).toEqual([{ name: 'bob', identifier: 'REPLY_1', created: 10 }]);
  });

  it('skips a page that is only hidden accounts and returns the next visible posts', async () => {
    localStorage.setItem(HIDDEN_USERS_STORAGE_KEY, JSON.stringify(['bob']));
    const calls: unknown[] = [];
    const original = async (params: Record<string, unknown>) => {
      calls.push(params.before);
      if (params.before === undefined) {
        return [
          { name: 'bob', identifier: 'POST_1', created: 40 },
          { name: 'bob', identifier: 'POST_2', created: 30 },
        ];
      }
      return [{ name: 'alice', identifier: 'POST_3', created: 10 }];
    };

    const result = await searchOmittingHiddenPublishers(original, feedSearch);

    expect(calls).toEqual([undefined, 30]);
    expect(result).toEqual([{ name: 'alice', identifier: 'POST_3', created: 10 }]);
  });

  it('leaves hidden accounts out of the new-posts preview beside the logo', () => {
    expect(
      newPostPreviewNames(
        [
          { name: 'bob', identifier: 'POST_1' },
          { name: 'alice', identifier: 'POST_2' },
          { name: 'me', identifier: 'POST_3' },
          { name: 'bob', identifier: 'POST_1' },
          { name: 'carol', identifier: 'POST_4' },
        ],
        'me',
        ['Bob']
      )
    ).toEqual(['alice', 'carol']);
  });
});
