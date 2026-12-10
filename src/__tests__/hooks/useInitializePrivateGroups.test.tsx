import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import type { ReactNode } from 'react';
import {
  HOME_GROUPS_WAIT_MS,
  useInitializePrivateGroups,
} from '../../hooks/useInitializePrivateGroups';
import {
  groupPostTimesAtom,
  memberGroupsAtom,
  memberGroupsFailedAtom,
  memberGroupsReloadAtom,
  postableGroupIdsAtom,
  privateGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../../state/global/profile';

const auth = vi.hoisted(() => ({ address: 'Qme' as string | undefined }));
const ops = vi.hoisted(() => ({
  buildSearchPrefix: async (entity: string | null) =>
    entity === null ? 'APP-GP-' : `APP-GP-${entity}-`,
  hashString: async (value: string) => `H(${value})`,
}));

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14 },
  useGlobal: () => ({
    auth: auth.address ? { address: auth.address } : null,
    identifierOperations: ops,
  }),
}));

const MEMBER_GROUPS = [
  {
    groupId: 1,
    groupName: 'Book club',
    isOpen: false,
    owner: 'Qother',
    ownerPrimaryName: 'Alice',
    memberCount: 5,
  },
  {
    groupId: 2,
    groupName: 'My subs',
    isOpen: false,
    owner: 'Qme',
    ownerPrimaryName: 'Me',
    memberCount: 9,
  },
  {
    groupId: 3,
    groupName: 'Alice paid',
    isOpen: false,
    owner: 'Qother',
    ownerPrimaryName: 'Alice',
    memberCount: 40,
  },
  // Open groups are not private.
  { groupId: 4, groupName: 'Town square', isOpen: true, owner: 'Qx' },
];

function respond(body: unknown) {
  return Promise.resolve({ ok: true, json: async () => body });
}

function chainFetch(url: string) {
  if (url === '/groups/member/Qme') return respond(MEMBER_GROUPS);
  if (url.startsWith('/arbitrary/resources/searchsimple?')) {
    return respond([
      {
        name: 'Alice',
        identifier: 'H(subscription_index)H(subscription-3)-v1',
      },
      { name: 'Me', identifier: 'H(subscription_index)H(subscription-2)-v1' },
      // Someone else's name can't make group 1 a subscription.
      {
        name: 'Mallory',
        identifier: 'H(subscription_index)H(subscription-1)-v1',
      },
    ]);
  }
  if (url.startsWith('/arbitrary/resources/search?')) {
    return respond([
      {
        name: 'Bob',
        identifier: 'APP-GP-1-abc-v1',
        created: 100,
        updated: 300,
      },
      { name: 'Bob', identifier: 'APP-GP-1-def-v1', created: 200 },
      // Not a group this account is in.
      { name: 'Eve', identifier: 'APP-GP-99-xyz-v1', created: 900 },
    ]);
  }
  return Promise.reject(new Error(`unexpected ${url}`));
}

function setup() {
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const view = renderHook(() => useInitializePrivateGroups(), { wrapper });
  return { store, ...view };
}

beforeEach(() => {
  auth.address = 'Qme';
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('useInitializePrivateGroups', () => {
  it('loads the closed groups, their subscriptions and their posts', async () => {
    const fetchMock = vi.fn(chainFetch);
    vi.stubGlobal('fetch', fetchMock);
    const { store } = setup();

    await waitFor(() =>
      expect(store.get(groupPostTimesAtom)).toEqual({ 1: 300 })
    );
    expect(store.get(privateGroupsAtom)?.map((g) => g.groupName)).toEqual([
      'Alice paid',
      'Book club',
      'My subs',
    ]);
    expect(store.get(memberGroupsAtom)).toEqual(
      new Map([
        [3, 'Alice paid'],
        [1, 'Book club'],
        [2, 'My subs'],
      ])
    );
    expect(store.get(subscriptionGroupIdsAtom)).toEqual([3, 2]);
    // Alice's subscription is hers to post in; your own is yours.
    expect(store.get(postableGroupIdsAtom)).toEqual([1, 2]);
    // One search for all subscriptions and one for all group posts.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shows the last result kept on the device at once', async () => {
    vi.stubGlobal('fetch', vi.fn(chainFetch));
    const first = setup();
    await waitFor(() =>
      expect(first.store.get(groupPostTimesAtom)).toEqual({ 1: 300 })
    );
    first.unmount();

    // The next open: the groups are there before the node answers.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {}))
    );
    const { store } = setup();
    expect(store.get(groupPostTimesAtom)).toEqual({ 1: 300 });
    expect(store.get(postableGroupIdsAtom)).toEqual([1, 2]);
    expect(store.get(privateGroupsAtom)).toHaveLength(3);
  });

  it('lets Home go on without groups when the node is slow', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {}))
    );
    const { store } = setup();
    expect(store.get(groupPostTimesAtom)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(HOME_GROUPS_WAIT_MS);
    });
    expect(store.get(groupPostTimesAtom)).toEqual({});
    expect(store.get(privateGroupsAtom)).toBeNull();
  });

  it('has nothing to load when signed out', async () => {
    auth.address = undefined;
    const fetchMock = vi.fn(chainFetch);
    vi.stubGlobal('fetch', fetchMock);
    const { store } = setup();

    expect(store.get(privateGroupsAtom)).toEqual([]);
    expect(store.get(groupPostTimesAtom)).toEqual({});
    expect(store.get(postableGroupIdsAtom)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('marks a failed fetch, and fetches again on Retry', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    const { store } = setup();

    await waitFor(() => expect(store.get(memberGroupsFailedAtom)).toBe(true));
    expect(store.get(memberGroupsAtom)).toBeNull();
    // Home is not kept waiting by the failure.
    expect(store.get(groupPostTimesAtom)).toEqual({});

    act(() => store.set(memberGroupsReloadAtom, 1));
    await waitFor(() => expect(store.get(memberGroupsAtom)).toEqual(new Map()));
    expect(store.get(memberGroupsFailedAtom)).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith('/groups/member/Qme');
  });
});
