import { describe, expect, it } from 'vitest';
import { buildDescription, deletedDescription } from '../../utils/tqc1';
import {
  commentNotificationKind,
  commentNotificationSearch,
  followedPostNotificationSearch,
  isOwnReply,
  isReplyToYou,
  mentionNotificationSearch,
  replyMentionNotificationSearch,
  replyNotificationSearch,
  revMentionNotificationSearch,
  revReplyNotificationSearch,
} from '../../utils/notificationQueries';

describe('notification searches', () => {
  it('matches Hub Quitter alerts for mentions and replies from anyone', () => {
    // No prefix: with it, Core matches the description from its start too,
    // and a mark can sit anywhere in it.
    expect(mentionNotificationSearch('post-prefix', 'HASH')).toEqual({
      service: 'DOCUMENT',
      identifier: 'post-prefix',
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
      description: encodeURIComponent('~rplyHASH~'),
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    expect(replyNotificationSearch('reply-prefix', 'HASH')).not.toHaveProperty(
      'names'
    );
  });

  it('finds Revs that mention you by the same marker as posts', () => {
    expect(revMentionNotificationSearch('rev-prefix', 'HASH')).toEqual({
      service: 'DOCUMENT',
      identifier: 'rev-prefix',
      description: encodeURIComponent('~@HASH~'),
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    expect(revMentionNotificationSearch('rev-prefix', 'HASH')).toEqual({
      ...mentionNotificationSearch('post-prefix', 'HASH'),
      identifier: 'rev-prefix',
    });
  });

  it('finds replies to your Revs with the Rev each one belongs to', () => {
    expect(revReplyNotificationSearch('rev-reply-prefix', 'HASH')).toEqual({
      service: 'DOCUMENT',
      identifier: 'rev-reply-prefix',
      description: encodeURIComponent('~rplyHASH~'),
      includeMetadata: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    expect(revReplyNotificationSearch('rev-reply-prefix', 'HASH')).toEqual({
      ...replyNotificationSearch('reply-prefix', 'HASH'),
      identifier: 'rev-reply-prefix',
      includeMetadata: true,
    });
  });

  it('finds replies that mention you by the same marker as posts', () => {
    expect(replyMentionNotificationSearch('reply-prefix', 'HASH')).toEqual({
      ...mentionNotificationSearch('reply-prefix', 'HASH'),
      includeMetadata: true,
    });
  });

  it('tells a reply to your post from one that only mentions you', () => {
    expect(isReplyToYou('#a,~@HASH~,~rplyHASH~', 'HASH')).toBe(true);
    expect(isReplyToYou('~@HASH~,~rplyOTHER~', 'HASH')).toBe(false);
    expect(isReplyToYou(undefined, 'HASH')).toBe(false);
  });

  it('drops a reply you wrote on your own post', () => {
    expect(isOwnReply('alice', 'alice')).toBe(true);
    expect(isOwnReply('bob', 'alice')).toBe(false);
    expect(isOwnReply(undefined, 'alice')).toBe(false);
  });

  it('loads new posts from people you follow the same way Hub does', () => {
    expect(followedPostNotificationSearch('post-prefix', ['igorcoin'])).toEqual(
      {
        service: 'DOCUMENT',
        identifier: 'post-prefix',
        names: ['igorcoin'],
        exactMatchNames: true,
        prefix: true,
        limit: 20,
        reverse: true,
        mode: 'ALL',
      }
    );
  });
});

describe('Torq Standard comment notifications', () => {
  const me = '0123456789abcdef';

  it('finds comments that answer or mention you in one search', () => {
    // No prefix: with it, Core would match the description from its start.
    expect(commentNotificationSearch(me)).toEqual({
      service: 'COMMENT',
      identifier: 'tqc1-',
      description: encodeURIComponent(`:${me}~`),
      includeMetadata: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
  });

  it('tells a reply from a mention by the description', () => {
    expect(
      commentNotificationKind(
        buildDescription({ answersKey: me, text: 'hi' }),
        me
      )
    ).toBe('reply');
    expect(
      commentNotificationKind(
        buildDescription({
          answersKey: 'ffffffffffffffff',
          mentionKeys: [me],
          text: 'hi @me',
        }),
        me
      )
    ).toBe('mention');
    // Its text may hold anything: only the tokens count.
    expect(
      commentNotificationKind(
        buildDescription({ answersKey: 'ffffffffffffffff', text: `:${me}~` }),
        me
      )
    ).toBeNull();
    expect(commentNotificationKind(deletedDescription(), me)).toBeNull();
    expect(commentNotificationKind('not a comment', me)).toBeNull();
  });
});
