import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

// Stable, like the real hook: a new function each render would refetch
// forever.
const fetchFollowedNames = vi.hoisted(() => async () => [] as string[]);

vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => fetchFollowedNames,
}));

vi.mock('../../utils/likeNotifications', () => ({
  loadLikeNotifications: vi.fn(async () => []),
}));

vi.mock('../../utils/superLikeNotifications', () => ({
  loadSuperLikeNotifications: vi.fn(async () => []),
}));

vi.mock('../../utils/notificationPosts', () => ({
  prefetchNotificationPosts: vi.fn(async () => {}),
}));

import { useGlobal } from 'qapp-core';
import { useNotifications } from '../../hooks/useNotifications';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';
import { markStartupSettled } from '../../utils/startupSettled';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import { buildDescription, commentIdentifier, nameKey } from '../../utils/tqc1';

// The mock hashes a value as HASH + value.
const SUPER_LIKE_MENTION = encodeURIComponent('~sl@HASHalice~');
const ACCOUNT_TAIL = encodeURIComponent('@HASHQALICE~');
const PERSON_MENTION = encodeURIComponent('~@HASHalice~');

type Row = {
  name: string;
  identifier: string;
  created: number;
  metadata?: { description?: string };
};

type SearchParams = { identifier?: string; description?: string };

function setup({
  address = 'QALICE',
  results = {} as Record<string, Row[]>,
  failing = [] as string[],
} = {}) {
  const global = makeGlobalMock({ authName: 'alice' });
  Object.assign(global, {
    auth: address ? { name: 'alice', address } : { name: 'alice' },
  });
  // Prefixes shaped as a node's: the app's hash, then the entity's.
  global.identifierOperations.buildSearchPrefix.mockImplementation(
    async (entityType: string, parentId: string) =>
      `APP-${entityType}-${parentId}-`
  );
  global.lists.fetchResourcesResultsOnly.mockImplementation(
    async (params: SearchParams) => {
      const key = `${params.identifier} ${params.description}`;
      if (failing.includes(key)) throw new Error('search failed');
      return results[key] ?? [];
    }
  );
  vi.mocked(useGlobal).mockReturnValue(
    global as unknown as ReturnType<typeof useGlobal>
  );
  return global;
}

function renderNotifications(existing: Notification[] = []) {
  const store = createStore();
  store.set(notificationsAtom, existing);
  const view = renderHook(() => useNotifications(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

const ids = (store: ReturnType<typeof createStore>) =>
  store.get(notificationsAtom).map((item) => item.id);

describe('useNotifications: reply, SuperLike, Q-App and website mentions', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => [] }))
    );
    resetQdnResourceCaches();
    markStartupSettled();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('tells you of Torq Standard comments that answer or mention you, from any app', async () => {
    const key = await nameKey('alice');
    const S = 'ab'.repeat(8);
    const reply = commentIdentifier(S, '0', 'reply0000000');
    const mention = commentIdentifier(S, '0', 'mention00000');
    const own = commentIdentifier(S, '0', 'own000000000');
    const row = (
      name: string,
      identifier: string,
      created: number,
      description: string
    ) => ({ name, identifier, created, metadata: { description } });
    setup({
      results: {
        [`tqc1- ${encodeURIComponent(`:${key}~`)}`]: [
          row('bob', reply, 3000, buildDescription({ answersKey: key })),
          row(
            'cy',
            mention,
            2900,
            buildDescription({ answersKey: 'f'.repeat(16), mentionKeys: [key] })
          ),
          // Your own comment answering your post is no news.
          row('alice', own, 2800, buildDescription({ answersKey: key })),
        ],
      },
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() =>
      expect(ids(store)).toEqual([
        `comment-bob-${reply}`,
        `comment-cy-${mention}`,
      ])
    );
    expect(
      store
        .get(notificationsAtom)
        .map((item) => [item.type, item.message, item.postName, item.postId])
    ).toEqual([
      ['reply', 'replied to you', 'bob', reply],
      ['mention', 'mentioned you in a comment', 'cy', mention],
    ]);
    unmount();
  });

  it('tells you a SuperLike’s message mentions you', async () => {
    const global = setup({
      results: {
        [`APP-REPLY-- ${SUPER_LIKE_MENTION}`]: [
          { name: 'bob', identifier: 'APP-REPLY--sl1', created: 2000 },
        ],
      },
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() =>
      expect(ids(store)).toEqual(['superlike-mention-APP-REPLY--sl1'])
    );
    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: 'APP-REPLY--',
      description: SUPER_LIKE_MENTION,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    expect(store.get(notificationsAtom)[0]).toEqual({
      id: 'superlike-mention-APP-REPLY--sl1',
      type: 'mention',
      userName: 'bob',
      message: 'mentioned you in a SuperLike',
      timestamp: 2000,
      unread: true,
      postId: 'APP-REPLY--sl1',
      postName: 'bob',
    });
    unmount();
  });

  it('tells you a reply mentions you, unless it’s to your post or yours', async () => {
    const global = setup({
      results: {
        [`APP-REPLY-- ${PERSON_MENTION}`]: [
          {
            name: 'bob',
            identifier: 'APP-REPLY--r1',
            created: 2000,
            metadata: { description: '~@HASHalice~,~rplyHASHcarol~' },
          },
          // A reply to your post is told as a reply.
          {
            name: 'carol',
            identifier: 'APP-REPLY--r2',
            created: 3000,
            metadata: { description: '~@HASHalice~,~rplyHASHalice~' },
          },
          // Your own reply isn't news.
          {
            name: 'alice',
            identifier: 'APP-REPLY--r3',
            created: 4000,
            metadata: { description: '~@HASHalice~,~rplyHASHbob~' },
          },
        ],
      },
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() =>
      expect(ids(store)).toEqual(['reply-mention-APP-REPLY--r1'])
    );
    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: 'APP-REPLY--',
      description: PERSON_MENTION,
      includeMetadata: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    expect(store.get(notificationsAtom)[0]).toEqual({
      id: 'reply-mention-APP-REPLY--r1',
      type: 'mention',
      userName: 'bob',
      message: 'mentioned you in a reply',
      timestamp: 2000,
      unread: true,
      postId: 'APP-REPLY--r1',
      postName: 'bob',
    });
    unmount();
  });

  it('keeps the last reply mentions when only that search fails', async () => {
    setup({ failing: [`APP-REPLY-- ${PERSON_MENTION}`] });
    const earlier: Notification[] = [
      {
        id: 'reply-mention-APP-REPLY--r1',
        type: 'mention',
        userName: 'bob',
        message: 'mentioned you in a reply',
        timestamp: 2,
        unread: false,
      },
      // Its own search answered, with nothing now.
      {
        id: 'mention-APP-POST-ROOT-p9',
        type: 'mention',
        userName: 'carol',
        message: 'mentioned you in a post',
        timestamp: 1,
        unread: false,
      },
    ];
    const { store, unmount } = renderNotifications(earlier);

    await waitFor(() =>
      expect(ids(store)).toEqual(['reply-mention-APP-REPLY--r1'])
    );
    unmount();
  });

  it('tells you a post or reply mentions your Q-App or website', async () => {
    const global = setup({
      results: {
        [`APP- ${ACCOUNT_TAIL}`]: [
          {
            name: 'bob',
            identifier: 'APP-POST-ROOT-p1',
            created: 1000,
            metadata: { description: '#qortal ~qapp@HASHQALICE~' },
          },
          {
            name: 'carol',
            identifier: 'APP-REPLY--r1',
            created: 3000,
            metadata: {
              description: '~@HASHdave~ ~qapp@HASHQALICE~ ~web@HASHQALICE~',
            },
          },
          // Without its description, there's no telling which it was.
          { name: 'dave', identifier: 'APP-POST-ROOT-p2', created: 4000 },
          // Your own post isn't news.
          {
            name: 'alice',
            identifier: 'APP-POST-ROOT-p3',
            created: 5000,
            metadata: { description: '~web@HASHQALICE~' },
          },
        ],
      },
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() => expect(ids(store)).toHaveLength(3));
    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: 'APP-',
      description: ACCOUNT_TAIL,
      includeMetadata: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    const byId = Object.fromEntries(
      store.get(notificationsAtom).map((item) => [item.id, item])
    );
    expect(byId['app-mention-APP-POST-ROOT-p1']).toMatchObject({
      type: 'mention',
      userName: 'bob',
      message: 'mentioned your Q-App',
      postId: 'APP-POST-ROOT-p1',
      postName: 'bob',
    });
    expect(byId['app-mention-APP-REPLY--r1']).toMatchObject({
      userName: 'carol',
      message: 'mentioned your Q-App',
      postId: 'APP-REPLY--r1',
    });
    expect(byId['website-mention-APP-REPLY--r1']).toMatchObject({
      userName: 'carol',
      message: 'mentioned your website',
      postId: 'APP-REPLY--r1',
    });
    unmount();
  });

  it('keeps only the rows that start with their search’s prefix', async () => {
    // A search for a mark sends no `prefix`, so Core matches its identifier
    // anywhere. A row that only contains the prefix isn't one it looked for.
    const REPLY = encodeURIComponent('~rplyHASHalice~');
    const global = setup({
      results: {
        [`APP-POST-ROOT- ${PERSON_MENTION}`]: [
          { name: 'bob', identifier: 'APP-POST-ROOT-p1', created: 1000 },
          { name: 'eve', identifier: 'x-APP-POST-ROOT-p2', created: 9000 },
        ],
        [`APP-REPLY-- ${REPLY}`]: [
          { name: 'carol', identifier: 'APP-REPLY--r1', created: 2000 },
          { name: 'eve', identifier: 'x-APP-REPLY--r2', created: 9000 },
        ],
        [`APP- ${ACCOUNT_TAIL}`]: [
          {
            name: 'dave',
            identifier: 'APP-POST-ROOT-p3',
            created: 3000,
            metadata: { description: '#qortal ~qapp@HASHQALICE~' },
          },
          {
            name: 'eve',
            identifier: 'x-APP-POST-ROOT-p4',
            created: 9000,
            metadata: { description: '~qapp@HASHQALICE~' },
          },
        ],
      },
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() =>
      expect(ids(store)).toEqual([
        'app-mention-APP-POST-ROOT-p3',
        'reply-APP-REPLY--r1',
        'mention-APP-POST-ROOT-p1',
      ])
    );
    const sent = global.lists.fetchResourcesResultsOnly.mock.calls.map(
      ([params]) => params as { prefix?: boolean; description?: string }
    );
    expect(sent.filter((params) => params.description)).not.toHaveLength(0);
    expect(
      sent.filter((params) => params.description && params.prefix)
    ).toEqual([]);
    unmount();
  });

  it('keeps the last Q-App and website mentions when only that search fails', async () => {
    setup({ failing: [`APP- ${ACCOUNT_TAIL}`] });
    const earlier: Notification[] = [
      {
        id: 'app-mention-APP-POST-ROOT-p1',
        type: 'mention',
        userName: 'bob',
        message: 'mentioned your Q-App',
        timestamp: 2,
        unread: false,
      },
      // Its own search answered, with nothing now.
      {
        id: 'mention-APP-POST-ROOT-p9',
        type: 'mention',
        userName: 'carol',
        message: 'mentioned you in a post',
        timestamp: 1,
        unread: false,
      },
    ];
    const { store, unmount } = renderNotifications(earlier);

    await waitFor(() =>
      expect(ids(store)).toEqual(['app-mention-APP-POST-ROOT-p1'])
    );
    unmount();
  });

  it('keeps the last person mentions when only that search fails', async () => {
    setup({ failing: [`APP-POST-ROOT- ${PERSON_MENTION}`] });
    const earlier: Notification[] = [
      {
        id: 'mention-APP-POST-ROOT-p9',
        type: 'mention',
        userName: 'carol',
        message: 'mentioned you in a post',
        timestamp: 2,
        unread: false,
      },
      // Its own search answered, with nothing now.
      {
        id: 'superlike-mention-APP-REPLY--sl1',
        type: 'mention',
        userName: 'bob',
        message: 'mentioned you in a SuperLike',
        timestamp: 1,
        unread: false,
      },
    ];
    const { store, unmount } = renderNotifications(earlier);

    await waitFor(() =>
      expect(ids(store)).toEqual(['mention-APP-POST-ROOT-p9'])
    );
    unmount();
  });

  it('doesn’t look for Q-App and website mentions without an address', async () => {
    const global = setup({ address: '' });
    const { unmount } = renderNotifications();

    await waitFor(() =>
      expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
        expect.objectContaining({ description: SUPER_LIKE_MENTION })
      )
    );
    expect(global.lists.fetchResourcesResultsOnly).not.toHaveBeenCalledWith(
      expect.objectContaining({ identifier: 'APP-' })
    );
    unmount();
  });
});
