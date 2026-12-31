import { describe, expect, it } from 'vitest';
import { applyOptimisticRepost } from '../../state/global/reposts';
import {
  dropRemovedPreviews,
  forgetRemoved,
  isResourceRemoved,
  removalPhase,
  rememberRemoved,
  settledRemovedIdentifierSet,
} from '../../state/global/removedContent';

describe('removed content', () => {
  it('hides a resource and can restore it', () => {
    const marked = rememberRemoved([], { name: 'alice', identifier: 'reply-1' });
    expect(isResourceRemoved(marked, 'alice', 'reply-1')).toBe(true);
    expect(isResourceRemoved(marked, 'bob', 'reply-1')).toBe(false);
    expect(forgetRemoved(marked, 'alice', 'reply-1')).toEqual([]);
  });

  it('keeps a fresh removal visible while it fades, then drops it', () => {
    const fresh = rememberRemoved([], { name: 'alice', identifier: 'reply-1' });
    const removedAt = fresh[0].removedAt || 0;
    expect(removalPhase(fresh, 'alice', 'reply-1', removedAt + 10)).toBe(
      'vanishing'
    );
    expect(settledRemovedIdentifierSet(fresh, removedAt + 10).has('reply-1')).toBe(
      false
    );
    expect(removalPhase(fresh, 'alice', 'reply-1', removedAt + 500)).toBe('gone');
    expect(settledRemovedIdentifierSet(fresh, removedAt + 500).has('reply-1')).toBe(
      true
    );
  });

  it('drops a deleted reply from a hover thread, including nested ones', () => {
    const comments = dropRemovedPreviews(
      [
        {
          identifier: 'reply-a',
          replies: [
            { identifier: 'reply-b', replies: [] },
            { identifier: 'reply-c', replies: [] },
          ],
        },
      ],
      new Set(['reply-b'])
    );
    expect(comments[0].replies.map((reply) => reply.identifier)).toEqual([
      'reply-c',
    ]);
  });
});

describe('optimistic unrepost', () => {
  it('removes the viewer from the repost list immediately', () => {
    const users = applyOptimisticRepost(
      [
        { userName: 'alice', timestamp: 1 },
        { userName: 'bob', timestamp: 2 },
      ],
      { postId: 'post-1', userName: 'alice', reposted: false }
    );
    expect(users.map((user) => user.userName)).toEqual(['bob']);
  });
});
