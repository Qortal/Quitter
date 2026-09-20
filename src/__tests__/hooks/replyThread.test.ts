import { describe, it, expect } from 'vitest';
import {
  mapPool,
  mergeOptimisticComments,
  mergeOptimisticResources,
  sortReplyMetas,
  summarizeReplyBody,
} from '../../hooks/replyThread';

describe('summarizeReplyBody', () => {
  it('normalizes mention braces and whitespace', () => {
    expect(summarizeReplyBody({ text: 'hey  @{Jane Doe}  ' })).toEqual({
      text: 'hey @Jane Doe',
      isEncrypted: false,
    });
  });

  it('marks encrypted replies', () => {
    expect(
      summarizeReplyBody({ text: 'hidden', encryptedContent: 'abc' })
    ).toEqual({
      text: '',
      isEncrypted: true,
    });
  });

  it('describes media-only replies', () => {
    expect(summarizeReplyBody({ images: [{}] })).toEqual({
      text: '',
      mediaLabel: 'Shared a photo',
      isEncrypted: false,
    });
  });

  it('describes poll-only replies', () => {
    expect(
      summarizeReplyBody({
        poll: {
          options: [
            { id: 'opt_1', text: 'Yes' },
            { id: 'opt_2', text: 'No' },
          ],
        },
      })
    ).toEqual({
      text: '',
      mediaLabel: 'Started a poll',
      isEncrypted: false,
    });
  });
});

describe('reply thread helpers', () => {
  it('sorts replies oldest first', () => {
    expect(
      sortReplyMetas([
        { identifier: 'b', created: 20 },
        { identifier: 'a', created: 5 },
      ]).map((item) => item.identifier)
    ).toEqual(['a', 'b']);
  });

  it('maps a pool without dropping results', async () => {
    const values = await mapPool([1, 2, 3, 4], 2, async (value) => value * 2);
    expect(values).toEqual([2, 4, 6, 8]);
  });

  it('appends optimistic replies that are not already fetched', () => {
    const merged = mergeOptimisticResources(
      [{ name: 'alice', identifier: 'reply-a', created: 10 }],
      [
        {
          id: 'opt-1',
          parentId: 'post-1',
          userName: 'carol',
          timestamp: 20,
        },
        {
          id: 'opt-2',
          parentId: 'post-2',
          userName: 'dave',
          timestamp: 30,
        },
      ],
      'post-1'
    );

    expect(merged.map((item) => item.identifier)).toEqual(['reply-a', 'opt-1']);
  });

  it('does not duplicate an optimistic reply after it is published', () => {
    const comments = mergeOptimisticComments(
      [
        {
          identifier: 'reply-a',
          userName: 'alice',
          timestamp: 10,
          text: 'Hi',
          isEncrypted: false,
          replies: [],
        },
      ],
      [
        {
          id: 'opt-1',
          publishedId: 'reply-a',
          parentId: 'post-1',
          userName: 'alice',
          text: 'Hi',
          timestamp: 10,
        },
      ],
      'post-1'
    );

    expect(comments).toHaveLength(1);
    expect(comments[0].identifier).toBe('reply-a');
  });

  it('nests an optimistic reply under the parent comment', () => {
    const comments = mergeOptimisticComments(
      [
        {
          identifier: 'reply-a',
          userName: 'alice',
          timestamp: 10,
          text: 'Hi',
          isEncrypted: false,
          replies: [],
        },
      ],
      [
        {
          id: 'opt-2',
          parentId: 'reply-a',
          userName: 'bob',
          text: 'Hello alice',
          timestamp: 20,
        },
      ],
      'post-1'
    );

    expect(comments).toHaveLength(1);
    expect(comments[0].replies.map((reply) => reply.text)).toEqual([
      'Hello alice',
    ]);
  });
});
