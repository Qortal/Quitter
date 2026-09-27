import { describe, expect, it } from 'vitest';
import {
  followedPostNotificationSearch,
  isOwnReply,
  mentionNotificationSearch,
  replyNotificationSearch,
} from '../../utils/notificationQueries';

describe('notification searches', () => {
  it('matches Hub Quitter alerts for mentions and replies from anyone', () => {
    expect(mentionNotificationSearch('post-prefix', 'HASH')).toEqual({
      service: 'DOCUMENT',
      identifier: 'post-prefix',
      prefix: true,
      description: encodeURIComponent('~@HASH~'),
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    expect(mentionNotificationSearch('post-prefix', 'HASH')).not.toHaveProperty(
      'names'
    );

    expect(replyNotificationSearch('reply-prefix', 'HASH')).toEqual({
      service: 'DOCUMENT',
      identifier: 'reply-prefix',
      prefix: true,
      description: encodeURIComponent('~rplyHASH~'),
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    expect(replyNotificationSearch('reply-prefix', 'HASH')).not.toHaveProperty(
      'names'
    );
  });

  it('drops a reply you wrote on your own post', () => {
    expect(isOwnReply('alice', 'alice')).toBe(true);
    expect(isOwnReply('bob', 'alice')).toBe(false);
    expect(isOwnReply(undefined, 'alice')).toBe(false);
  });

  it('loads new posts from people you follow the same way Hub does', () => {
    expect(followedPostNotificationSearch('post-prefix', ['igorcoin'])).toEqual({
      service: 'DOCUMENT',
      identifier: 'post-prefix',
      names: ['igorcoin'],
      exactMatchNames: true,
      prefix: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
  });
});
