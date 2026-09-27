import { describe, expect, it } from 'vitest';
import { loadLikeNotifications } from '../../utils/likeNotifications';
import type { QdnSearchParams } from '../../utils/qdnResourceSearch';

describe('loadLikeNotifications', () => {
  it('combines everyone who liked one post and skips the author', async () => {
    const search = async (params: QdnSearchParams) => {
      if (params.identifier === 'post-prefix') {
        return [{ name: 'me', identifier: 'POST_1', created: 10 }];
      }
      if (params.identifier === 'reply-prefix') {
        return [{ name: 'me', identifier: 'REPLY_1', created: 20 }];
      }
      if (params.identifier === 'LIKEhash-POST_1') {
        return [
          { name: 'me', created: 30 },
          { name: 'alice', created: 40 },
          { name: 'bob', created: 50 },
          { name: 'cara', created: 60 },
          { name: 'dave', created: 70 },
        ];
      }
      if (params.identifier === 'LIKEhash-REPLY_1') {
        return [{ name: 'erin', created: 80 }];
      }
      return [];
    };

    const notifications = await loadLikeNotifications({
      userName: 'me',
      postPrefix: 'post-prefix',
      replyPrefix: 'reply-prefix',
      search,
      hash: async (value) => (value === 'like' ? 'LIKE' : `hash-${value}`),
    });

    expect(notifications).toEqual([
      {
        id: 'like-POST_1',
        type: 'like',
        userName: 'dave',
        actorNames: ['dave', 'cara', 'bob', 'alice'],
        message: 'liked your recent post',
        timestamp: 70,
        unread: true,
        postId: 'POST_1',
        postName: 'me',
      },
      {
        id: 'like-REPLY_1',
        type: 'like',
        userName: 'erin',
        actorNames: ['erin'],
        message: 'liked your reply',
        timestamp: 80,
        unread: true,
        postId: 'REPLY_1',
        postName: 'me',
      },
    ]);
  });
});