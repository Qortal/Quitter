import { beforeEach, describe, expect, it } from 'vitest';
import { createStore } from 'jotai';
import {
  EMPTY_PENDING,
  REV_PENDING_STORAGE_KEY,
  addRevReactionAtom,
  cancelRevReactionAtom,
  clearSavedRevPendingAtom,
  describeRevPending,
  discardRevPendingAtom,
  pendingTotal,
  revPendingAtom,
  revPendingCountAtom,
  revPendingOwnerAtom,
  revPendingStoreAtom,
  toggleLike,
  toggleRevLikeAtom,
  withoutSaved,
  type PendingRevActions,
} from '../../state/global/revPending';
import { optimisticLikesAtom, shownLikesAtom } from '../../state/global/likes';

const ann = { identifier: 'rev-ann', name: 'ann' };
const bob = { identifier: 'rev-bob', name: 'bob' };

function freshStore(owner = 'viewer') {
  const store = createStore();
  store.set(revPendingStoreAtom, {});
  store.set(revPendingOwnerAtom, owner);
  return store;
}

describe('toggleLike', () => {
  it('waits to like a Rev not liked yet', () => {
    const next = toggleLike(EMPTY_PENDING, ann, false, 5);
    expect(next.likes['rev-ann']).toEqual({
      revIdentifier: 'rev-ann',
      revName: 'ann',
      liked: true,
      at: 5,
    });
  });

  it('keeps the Rev’s own like emoji with it', () => {
    const next = toggleLike(
      EMPTY_PENDING,
      { ...ann, likeEmoji: '🔥' },
      false,
      5
    );
    expect(next.likes['rev-ann']?.emoji).toBe('🔥');
    expect(
      toggleLike(EMPTY_PENDING, ann, false, 5).likes['rev-ann']
    ).not.toHaveProperty('emoji');
  });

  it('waits to take back a like already saved', () => {
    const next = toggleLike(EMPTY_PENDING, ann, true, 5);
    expect(next.likes['rev-ann']?.liked).toBe(false);
  });

  it('drops the change when flipped back, instead of an undo', () => {
    const liked = toggleLike(EMPTY_PENDING, ann, false, 5);
    // The heart now shows liked; tapping again goes back to how QDN has it.
    expect(toggleLike(liked, ann, true, 6).likes).toEqual({});
    const unliked = toggleLike(EMPTY_PENDING, ann, true, 5);
    expect(toggleLike(unliked, ann, false, 6).likes).toEqual({});
  });

  it('leaves other Revs and reactions alone', () => {
    const start: PendingRevActions = {
      likes: toggleLike(EMPTY_PENDING, bob, false, 1).likes,
      reactions: [
        {
          id: 'r1',
          revIdentifier: 'rev-bob',
          revName: 'bob',
          emoji: '🔥',
          at: 1,
        },
      ],
    };
    const next = toggleLike(start, ann, false, 2);
    expect(Object.keys(next.likes).sort()).toEqual(['rev-ann', 'rev-bob']);
    expect(next.reactions).toBe(start.reactions);
  });
});

describe('withoutSaved', () => {
  it('keeps what changed or was added while saving', () => {
    const saved = toggleLike(EMPTY_PENDING, ann, false, 1);
    const reaction = {
      id: 'r1',
      revIdentifier: 'rev-ann',
      revName: 'ann',
      emoji: '🔥',
      at: 1,
    };
    const later = {
      id: 'r2',
      revIdentifier: 'rev-bob',
      revName: 'bob',
      emoji: '😍',
      at: 3,
    };
    // While Hub asked, bob's Rev was liked and another reaction added.
    const now: PendingRevActions = {
      likes: {
        ...saved.likes,
        ...toggleLike(EMPTY_PENDING, bob, false, 2).likes,
      },
      reactions: [reaction, later],
    };
    const left = withoutSaved(now, {
      likes: Object.values(saved.likes),
      reactions: [reaction],
    });
    expect(Object.keys(left.likes)).toEqual(['rev-bob']);
    expect(left.reactions).toEqual([later]);
  });

  it('keeps a like changed again since it was sent', () => {
    const sent = toggleLike(EMPTY_PENDING, ann, true, 1);
    const changed = toggleLike(EMPTY_PENDING, ann, false, 9);
    const left = withoutSaved(changed, {
      likes: Object.values(sent.likes),
      reactions: [],
    });
    expect(left.likes['rev-ann']?.at).toBe(9);
  });
});

describe('describeRevPending', () => {
  it('counts likes, unlikes, and reactions', () => {
    const actions: PendingRevActions = {
      likes: {
        ...toggleLike(EMPTY_PENDING, ann, false, 1).likes,
        ...toggleLike(EMPTY_PENDING, bob, true, 1).likes,
      },
      reactions: [
        { id: 'a', revIdentifier: 'x', revName: 'x', emoji: '🔥', at: 1 },
        { id: 'b', revIdentifier: 'x', revName: 'x', emoji: '😂', at: 2 },
      ],
    };
    expect(describeRevPending(actions)).toBe('1 like · 1 unlike · 2 reactions');
    expect(pendingTotal(actions)).toBe(4);
    expect(describeRevPending(EMPTY_PENDING)).toBe('');
  });
});

describe('the waiting queue', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('queues likes and reactions for whoever is signed in', () => {
    const store = freshStore();
    store.set(toggleRevLikeAtom, { rev: ann, shown: false });
    store.set(addRevReactionAtom, { rev: bob, emoji: '🔥' });
    expect(store.get(revPendingCountAtom)).toBe(2);
    expect(store.get(revPendingAtom).reactions[0]).toMatchObject({
      revIdentifier: 'rev-bob',
      revName: 'bob',
      emoji: '🔥',
    });

    // Another account on the same device has its own.
    store.set(revPendingOwnerAtom, 'other');
    expect(store.get(revPendingCountAtom)).toBe(0);
    store.set(revPendingOwnerAtom, 'viewer');
    expect(store.get(revPendingCountAtom)).toBe(2);
  });

  it('keeps nothing when nobody is signed in', () => {
    const store = freshStore('');
    store.set(toggleRevLikeAtom, { rev: ann, shown: false });
    store.set(addRevReactionAtom, { rev: ann, emoji: '🔥' });
    expect(store.get(revPendingStoreAtom)).toEqual({});
  });

  it('stays on the device until saved or discarded', () => {
    const store = freshStore();
    store.set(toggleRevLikeAtom, { rev: ann, shown: false });
    const kept = JSON.parse(
      localStorage.getItem(REV_PENDING_STORAGE_KEY) ?? '{}'
    );
    expect(kept.viewer.likes['rev-ann'].liked).toBe(true);

    store.set(discardRevPendingAtom);
    expect(store.get(revPendingCountAtom)).toBe(0);
    // An account with nothing waiting leaves no entry behind.
    expect(store.get(revPendingStoreAtom)).toEqual({});
  });

  it('takes back one reaction', () => {
    const store = freshStore();
    store.set(addRevReactionAtom, { rev: ann, emoji: '🔥' });
    store.set(addRevReactionAtom, { rev: ann, emoji: '😍' });
    const [first, second] = store.get(revPendingAtom).reactions;
    store.set(cancelRevReactionAtom, first.id);
    expect(store.get(revPendingAtom).reactions).toEqual([second]);
  });

  it('clears only what was saved', () => {
    const store = freshStore();
    store.set(toggleRevLikeAtom, { rev: ann, shown: false });
    store.set(addRevReactionAtom, { rev: ann, emoji: '🔥' });
    const asked = store.get(revPendingAtom);
    store.set(toggleRevLikeAtom, { rev: bob, shown: false });
    store.set(clearSavedRevPendingAtom, {
      likes: Object.values(asked.likes),
      reactions: asked.reactions,
    });
    expect(Object.keys(store.get(revPendingAtom).likes)).toEqual(['rev-bob']);
    expect(store.get(revPendingAtom).reactions).toEqual([]);
  });

  it('reads damaged data on the device as nothing waiting', () => {
    const store = freshStore();
    store.set(revPendingStoreAtom, {
      viewer: { likes: null, reactions: 'nope' },
    } as unknown as Record<string, PendingRevActions>);
    expect(store.get(revPendingAtom)).toEqual(EMPTY_PENDING);
    store.set(toggleRevLikeAtom, { rev: ann, shown: false });
    expect(store.get(revPendingCountAtom)).toBe(1);
  });
});

describe('shownLikesAtom', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('counts a like waiting for approval as given', () => {
    const store = freshStore();
    store.set(optimisticLikesAtom, {
      'post-1': { postId: 'post-1', userName: 'viewer', liked: true },
    });
    const before = store.get(shownLikesAtom);
    expect(before).toBe(store.get(optimisticLikesAtom));

    store.set(toggleRevLikeAtom, { rev: ann, shown: false });
    store.set(toggleRevLikeAtom, { rev: bob, shown: true });
    expect(store.get(shownLikesAtom)).toEqual({
      'post-1': { postId: 'post-1', userName: 'viewer', liked: true },
      'rev-ann': { postId: 'rev-ann', userName: 'viewer', liked: true },
      'rev-bob': { postId: 'rev-bob', userName: 'viewer', liked: false },
    });
  });
});
