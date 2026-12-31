import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { checkGroupHasSubscription, fetchGroupInfo } = vi.hoisted(() => ({
  checkGroupHasSubscription: vi.fn(),
  fetchGroupInfo: vi.fn(),
}));

vi.mock('qapp-core', () => ({
  checkGroupHasSubscription: (...args: unknown[]) =>
    checkGroupHasSubscription(...args),
}));

vi.mock('../../utils/groupMetadata', () => ({
  fetchGroupInfo: (groupId: number) => fetchGroupInfo(groupId),
  fetchPrimaryName: async (address: string) =>
    address === 'Qsimon' ? 'Simon James' : '',
}));

import {
  lastSubscriptionButtonState,
  loadProfileSubscriptions,
  peekProfileSubscriptions,
  rememberSubscriptionButtonState,
  resetProfileSubscriptionCache,
} from '../../utils/profileSubscriptions';

type Operations = Parameters<typeof loadProfileSubscriptions>[2];

const STORAGE_KEY = 'torq-profile-subscriptions-v1';
const operations = { hashString: vi.fn() } as unknown as Operations;
const mansion = { groupId: 7, title: 'Mansion' };
const garden = { groupId: 8, title: 'Garden' };

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function ownedGroups(ids: number[]) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/names/Simon%20James') {
      return {
        ok: true,
        json: async () => ({ name: 'Simon James', owner: 'Qsimon' }),
      };
    }
    if (url === '/groups/owner/Qsimon') {
      return {
        ok: true,
        json: async () => ids.map((groupId) => ({ groupId, isOpen: false })),
      };
    }
    return { ok: false, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function storeOnDevice(subscriptions: Array<typeof mansion>, count: number) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      'Simon James': { subscriptions, subscriberCount: count, at: Date.now() },
    })
  );
}

function storedOnDevice() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
}

describe('profile subscriptions', () => {
  beforeEach(() => {
    resetProfileSubscriptionCache();
    checkGroupHasSubscription.mockReset();
    fetchGroupInfo.mockReset();
    // Five members: the owner and four subscribers.
    fetchGroupInfo.mockImplementation(async (groupId: number) => ({
      groupId,
      memberCount: 5,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetProfileSubscriptionCache();
  });

  it('shows a subscription as soon as its check finds it', async () => {
    ownedGroups([7, 9]);
    const slow = deferred<{ exists: boolean }>();
    checkGroupHasSubscription.mockImplementation(async (groupId: number) =>
      groupId === 7 ? { exists: true, ...mansion } : slow.promise
    );
    let done = false;
    const load = loadProfileSubscriptions('Simon James', [7], operations);
    void load.then(() => {
      done = true;
    });

    await vi.waitFor(() =>
      expect(peekProfileSubscriptions('Simon James')).toEqual({
        subscriptions: [mansion],
        subscriberCount: 4,
      })
    );
    expect(checkGroupHasSubscription).toHaveBeenCalledWith(9, operations);
    expect(done).toBe(false);

    slow.resolve({ exists: false });
    await expect(load).resolves.toEqual({
      subscriptions: [mansion],
      subscriberCount: 4,
    });
  });

  it('keeps what is shown until every check is done, then drops what is gone', async () => {
    storeOnDevice([mansion, garden], 9);
    ownedGroups([7, 8]);
    const slow = deferred<{ exists: boolean }>();
    checkGroupHasSubscription.mockImplementation(async (groupId: number) =>
      groupId === 7 ? { exists: true, ...mansion } : slow.promise
    );
    const load = loadProfileSubscriptions('Simon James', [7], operations);

    await vi.waitFor(() =>
      expect(checkGroupHasSubscription).toHaveBeenCalledWith(8, operations)
    );
    expect(peekProfileSubscriptions('Simon James')).toEqual({
      subscriptions: [mansion, garden],
      subscriberCount: 9,
    });

    slow.resolve({ exists: false });
    await load;
    expect(peekProfileSubscriptions('Simon James')).toEqual({
      subscriptions: [mansion],
      subscriberCount: 4,
    });
    expect(storedOnDevice()['Simon James'].subscriptions).toEqual([mansion]);
  });

  it('checks each group once for loads that overlap', async () => {
    const fetchMock = ownedGroups([7, 8]);
    checkGroupHasSubscription.mockImplementation(async (groupId: number) =>
      groupId === 7 ? { exists: true, ...mansion } : { exists: false }
    );

    await Promise.all([
      loadProfileSubscriptions('Simon James', undefined, operations),
      loadProfileSubscriptions('Simon James', [7], operations),
    ]);
    await loadProfileSubscriptions('Simon James', [7], operations);

    expect(checkGroupHasSubscription).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.filter(([url]) => url === '/names/Simon%20James')
    ).toHaveLength(1);
    expect(peekProfileSubscriptions('Simon James')?.subscriptions).toEqual([
      mansion,
    ]);
  });

  it('shows the last result at once after Torq reopens', async () => {
    ownedGroups([7]);
    checkGroupHasSubscription.mockResolvedValue({ exists: true, ...mansion });
    await loadProfileSubscriptions('Simon James', [7], operations);

    vi.resetModules();
    const reopened = await import('../../utils/profileSubscriptions');

    expect(reopened.peekProfileSubscriptions('Simon James')).toEqual({
      subscriptions: [mansion],
      subscriberCount: 4,
    });
  });

  it('forgets a profile on this device once its subscriptions are gone', async () => {
    storeOnDevice([mansion], 4);
    ownedGroups([7]);
    checkGroupHasSubscription.mockResolvedValue({ exists: false });

    await loadProfileSubscriptions('Simon James', [7], operations);

    expect(peekProfileSubscriptions('Simon James')).toEqual({
      subscriptions: [],
      subscriberCount: null,
    });
    expect(storedOnDevice()).toEqual({});
  });

  it('keeps what the button said for each viewer and group', async () => {
    rememberSubscriptionButtonState('Qviewer:viewer', 7, 'owner');
    rememberSubscriptionButtonState('Qviewer:viewer', 8, 'subscribed');
    rememberSubscriptionButtonState(null, 9, 'owner');

    expect(lastSubscriptionButtonState('Qviewer:viewer', 7)).toBe('owner');
    expect(lastSubscriptionButtonState('Qother:other', 7)).toBeNull();
    expect(lastSubscriptionButtonState(null, 9)).toBeNull();

    rememberSubscriptionButtonState('Qviewer:viewer', 7, 'subscribe');
    expect(lastSubscriptionButtonState('Qviewer:viewer', 7)).toBeNull();

    vi.resetModules();
    const reopened = await import('../../utils/profileSubscriptions');
    expect(reopened.lastSubscriptionButtonState('Qviewer:viewer', 8)).toBe(
      'subscribed'
    );
  });
});
