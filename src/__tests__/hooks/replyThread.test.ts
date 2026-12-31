import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assignRepliesByLocation,
  countDescendantReplies,
  dedupeReplyMetas,
  excludeNestedSiblingMetas,
  filterDirectChildMetas,
  isConversationChildOf,
  isDirectReplyTo,
  isTopLevelConversationReply,
  mapPool,
  mergeOptimisticComments,
  mergeOptimisticResources,
  overlayRecognizedReplies,
  mergeReplyMetas,
  patchReplyPreview,
  refineChildMetas,
  inlineReplyThreadEnabled,
  shouldAutoExpandConversation,
  sortReplyMetas,
  summarizeReplyBody,
  threadFamilyColor,
  threadFamilyPalette,
  expandParentsForPreview,
  readReplyPreviews,
  rememberOptimisticReplies,
  rememberReplyPreviewTree,
  rememberReplyPreviews,
  resetReplyPreviewCache,
  retiredOptimisticIds,
  stripRetiredReplyPreviews,
  seedBranchesFromReplyPreviews,
  seededReplyPost,
  settleWithin,
  toOptimisticConversationPost,
  unavailableReplyPreviews,
  type ReplyPreview,
} from '../../hooks/replyThread';

afterEach(() => {
  resetReplyPreviewCache();
});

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
      mediaKinds: ['image'],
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
      mediaKinds: ['poll'],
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

  it('auto-expands nested replies until the depth or card cap', () => {
    expect(inlineReplyThreadEnabled(true, true, false, 2)).toBe(true);
    expect(inlineReplyThreadEnabled(true, false, false, 2)).toBe(false);
    expect(inlineReplyThreadEnabled(false, true, true, 2)).toBe(true);
    expect(inlineReplyThreadEnabled(false, true, false, 2)).toBe(false);
    expect(inlineReplyThreadEnabled(true, true, false, 0)).toBe(false);
    expect(shouldAutoExpandConversation(3, 1)).toBe(true);
    expect(shouldAutoExpandConversation(20, 8)).toBe(true);
    expect(shouldAutoExpandConversation(3, 20)).toBe(true);
    expect(shouldAutoExpandConversation(3, 40)).toBe(false);
    expect(shouldAutoExpandConversation(500, 1)).toBe(false);
  });

  it('keeps a main reply and its nested replies on the same grey or blue family', () => {
    const dark = threadFamilyPalette('dark');
    expect(threadFamilyColor(0, dark)).toBe('#8b98a5');
    expect(threadFamilyColor(1, dark)).toBe('#1a8cd8');
    expect(threadFamilyColor(0, threadFamilyPalette('dark', 'hub30'))).toBe(
      '#989BA7'
    );
    expect(threadFamilyColor(1, threadFamilyPalette('light'))).toBe('#1a8cd8');
  });

  it('builds an optimistic conversation post under the immediate parent', () => {
    const post = toOptimisticConversationPost({
      id: 'opt-2',
      parentId: 'reply-a',
      parentName: 'alice',
      userName: 'bob',
      text: 'Hello alice',
      timestamp: 20,
    });

    expect(post.qortalMetadata.identifier).toBe('opt-2');
    expect(post.data.location).toEqual({
      name: 'alice',
      identifier: 'reply-a',
      service: 'DOCUMENT',
    });
  });

  it('carries the author formatting onto the optimistic card', () => {
    const post = toOptimisticConversationPost({
      id: 'opt-italic',
      parentId: 'POST_1',
      userName: 'bob',
      text: "If it's real crypto",
      richText: "If it's <i>real</i> crypto",
      plainLinks: ['qortal://APP/Q-Tube/video/Alice/vid'],
      timestamp: 20,
    });

    expect(post.data.richText).toBe("If it's <i>real</i> crypto");
    expect(post.data.plainLinks).toEqual([
      'qortal://APP/Q-Tube/video/Alice/vid',
    ]);
  });

  it('keeps a reply photo and does not invent a blank reply target', () => {
    const post = toOptimisticConversationPost({
      id: 'opt-photo',
      parentId: 'POST_1',
      userName: 'bob',
      text: '',
      timestamp: 20,
      images: ['blob:photo'],
    });

    expect(post.data.location).toEqual({
      identifier: 'POST_1',
      service: 'DOCUMENT',
    });
    expect(post.data.images).toEqual([{ src: 'blob:photo' }]);
  });

  it('keeps a poll on a reply at any depth', () => {
    const poll = {
      options: [
        { id: 'opt_1', text: 'Yes' },
        { id: 'opt_2', text: 'No' },
      ],
    };
    const post = toOptimisticConversationPost({
      id: 'opt-poll',
      parentId: 'reply-a',
      userName: 'carol',
      text: '',
      timestamp: 30,
      poll,
    });

    expect(post.data.poll).toEqual(poll);
    expect(post.data.location.identifier).toBe('reply-a');
  });
});

describe('rememberOptimisticReplies', () => {
  it('replaces the temporary comment once the reply is published', () => {
    rememberOptimisticReplies('post-1', [
      {
        id: 'opt-1',
        parentId: 'post-1',
        userName: 'carol',
        text: 'Just posted',
        timestamp: 50,
      },
    ]);
    rememberOptimisticReplies('post-1', [
      {
        id: 'opt-1',
        parentId: 'post-1',
        userName: 'carol',
        text: 'Just posted',
        timestamp: 50,
        publishedId: 'reply-real',
      },
    ]);

    expect(
      readReplyPreviews('post-1')?.map((comment) => comment.identifier)
    ).toEqual(['reply-real']);
  });

  it('keeps a poll-only reply on the hover card', () => {
    rememberOptimisticReplies('reply-a', [
      {
        id: 'opt-poll',
        parentId: 'reply-a',
        userName: 'dave',
        text: '',
        timestamp: 60,
        mediaLabel: 'Started a poll',
        mediaKinds: ['poll'],
      },
    ]);

    expect(readReplyPreviews('reply-a')).toEqual([
      expect.objectContaining({
        identifier: 'opt-poll',
        userName: 'dave',
        mediaLabel: 'Started a poll',
        mediaKinds: ['poll'],
      }),
    ]);
  });
});

describe('published reply is shown once', () => {
  const published = {
    id: 'opt-1',
    publishedId: 'reply-real',
    parentId: 'post-1',
    userName: 'carol',
    text: 'Just posted',
    timestamp: 50,
  };

  it('drops the temporary hover row when the published reply is already listed', () => {
    const comments = mergeOptimisticComments(
      [
        {
          identifier: 'opt-1',
          userName: 'carol',
          timestamp: 50,
          text: 'Just posted',
          isEncrypted: false,
          replies: [],
        },
        {
          identifier: 'reply-real',
          userName: 'carol',
          timestamp: 50,
          text: 'Just posted',
          isEncrypted: false,
          replies: [],
        },
      ],
      [published],
      'post-1'
    );

    expect(comments.map((comment) => comment.identifier)).toEqual([
      'reply-real',
    ]);
  });

  it('drops the temporary preview a later snapshot would otherwise keep', () => {
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'opt-1',
        userName: 'carol',
        timestamp: 50,
        text: 'Just posted',
        isEncrypted: false,
        replies: [],
      },
    ]);
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'reply-real',
        userName: 'carol',
        timestamp: 50,
        text: 'Just posted',
        isEncrypted: false,
        replies: [],
      },
    ]);
    expect(
      readReplyPreviews('reply-a')?.map((comment) => comment.identifier)
    ).toEqual(['reply-real', 'opt-1']);

    stripRetiredReplyPreviews(
      retiredOptimisticIds([{ id: 'opt-1', publishedId: 'reply-real' }])
    );

    expect(
      readReplyPreviews('reply-a')?.map((comment) => comment.identifier)
    ).toEqual(['reply-real']);
  });

  it('does not place both the temporary and published reply in the thread', () => {
    rememberReplyPreviews('post-1', [
      {
        identifier: 'opt-1',
        userName: 'carol',
        timestamp: 50,
        text: 'Just posted',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const posts = overlayRecognizedReplies(
      [
        {
          qortalMetadata: { identifier: 'reply-real' },
          data: { text: 'Just posted' },
        },
      ],
      'post-1',
      [published]
    );

    expect(posts.map((post) => post.qortalMetadata.identifier)).toEqual([
      'reply-real',
    ]);
  });

  it('shows the image of a reply just sent, not the text-only hover copy', () => {
    rememberReplyPreviews('post-2', [
      {
        identifier: 'reply-photo',
        userName: 'carol',
        timestamp: 60,
        text: 'With a photo',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const listed: Array<{
      qortalMetadata: { identifier: string };
      data: unknown;
    }> = [];
    const posts = overlayRecognizedReplies(listed, 'post-2', [
      {
        id: 'opt-photo',
        publishedId: 'reply-photo',
        parentId: 'post-2',
        userName: 'carol',
        text: 'With a photo',
        timestamp: 60,
        images: ['blob:photo'],
      },
    ]);

    expect(posts).toHaveLength(1);
    expect(
      (posts[0].data as { images?: Array<{ src: string }> }).images
    ).toEqual([{ src: 'blob:photo' }]);
  });

  it('keeps a fetched reply body over the copy made while sending', () => {
    const posts = overlayRecognizedReplies(
      [
        {
          qortalMetadata: { identifier: 'reply-fetched' },
          data: { text: 'Fetched', images: [{ src: 'UklGR' }] },
        },
      ],
      'post-3',
      [
        {
          id: 'opt-3',
          publishedId: 'reply-fetched',
          parentId: 'post-3',
          userName: 'carol',
          text: 'Fetched',
          timestamp: 70,
        },
      ]
    );

    expect((posts[0].data as { images?: unknown[] }).images).toEqual([
      { src: 'UklGR' },
    ]);
  });
});

describe('expandParentsForPreview', () => {
  it('walks a reply to a reply back to the post the hover already loaded', () => {
    rememberReplyPreviewTree('POST_1', [
      {
        identifier: 'REPLY_A',
        userName: 'igorcoin',
        timestamp: 10,
        text: 'awesome',
        isEncrypted: false,
        replies: [
          {
            identifier: 'REPLY_B',
            userName: 'Simon James',
            timestamp: 20,
            text: 'Should I create a tutorial?',
            isEncrypted: false,
            replies: [],
          },
        ],
      },
    ]);

    expect(expandParentsForPreview('REPLY_B')).toEqual(['POST_1', 'REPLY_A']);
    expect(expandParentsForPreview('REPLY_A')).toEqual(['POST_1']);
  });
});

describe('rememberReplyPreviews', () => {
  it('keeps hover text when a later thread list has not loaded that reply', () => {
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'reply-b',
        userName: 'IronFixXxeR',
        timestamp: 20,
        text: 'Look at what I have on SubWire',
        isEncrypted: false,
        replies: [],
      },
    ]);
    rememberReplyPreviews('reply-a', []);

    expect(
      readReplyPreviews('reply-a')?.map((comment) => comment.text)
    ).toEqual(['Look at what I have on SubWire']);
  });

  it('keeps a loaded photo reply when a later list still has it loading', () => {
    const photoReply = {
      identifier: 'reply-b',
      userName: 'bob',
      timestamp: 20,
      text: '',
      mediaKinds: ['image' as const],
      isEncrypted: false,
      replies: [],
    };
    rememberReplyPreviews('reply-a', [{ ...photoReply, bodyState: 'loading' }]);
    rememberReplyPreviews('reply-a', [photoReply]);

    expect(readReplyPreviews('reply-a')?.[0]).toMatchObject({
      mediaKinds: ['image'],
    });
    expect(readReplyPreviews('reply-a')?.[0]?.bodyState).toBeUndefined();

    rememberReplyPreviews('reply-a', [
      { ...photoReply, mediaKinds: undefined, bodyState: 'loading' },
    ]);
    expect(readReplyPreviews('reply-a')?.[0]?.bodyState).toBeUndefined();
  });
});

describe('patchReplyPreview', () => {
  const listedTree = (
    bodyState: ReplyPreview['bodyState'] = 'loading'
  ): ReplyPreview[] => [
    {
      identifier: 'reply-a',
      userName: 'alice',
      timestamp: 10,
      text: 'Top comment',
      isEncrypted: false,
      replies: [
        {
          identifier: 'reply-b',
          userName: 'bob',
          timestamp: 20,
          text: '',
          isEncrypted: false,
          bodyState,
          replies: [],
        },
      ],
    },
  ];

  it('fills in a reply in its parent list and in the post tree above it', () => {
    rememberReplyPreviewTree('post-1', listedTree(), true);

    patchReplyPreview('reply-a', 'reply-b', {
      text: 'Nested reply',
      bodyState: undefined,
    });

    for (const nested of [
      readReplyPreviews('reply-a')?.[0],
      readReplyPreviews('post-1')?.[0]?.replies[0],
    ]) {
      expect(nested?.text).toBe('Nested reply');
      expect(nested?.bodyState).toBeUndefined();
    }
  });

  it('drops a reply only from under the parent it was listed with', () => {
    rememberReplyPreviewTree('post-1', listedTree(), true);
    rememberReplyPreviews('reply-z', [
      {
        identifier: 'reply-b',
        userName: 'bob',
        timestamp: 20,
        text: 'Its real parent',
        isEncrypted: false,
        replies: [],
      },
    ]);

    patchReplyPreview('reply-a', 'reply-b', null);

    expect(readReplyPreviews('reply-a')).toEqual([]);
    expect(readReplyPreviews('post-1')?.[0]?.replies).toEqual([]);
    expect(readReplyPreviews('reply-z')?.[0]?.text).toBe('Its real parent');
  });

  it('finds replies the node could not download, with their parents', () => {
    rememberReplyPreviewTree('post-1', listedTree('unavailable'), true);

    expect(
      unavailableReplyPreviews('post-1').map(({ parentId, reply }) => [
        parentId,
        reply.identifier,
      ])
    ).toEqual([['reply-a', 'reply-b']]);
  });
});

describe('settleWithin', () => {
  it('stops waiting when the time runs out and when the work finishes', async () => {
    vi.useFakeTimers();
    try {
      let finished = false;
      const slow = new Promise<void>(() => {});
      void settleWithin(slow, 1000).then(() => {
        finished = true;
      });
      await vi.advanceTimersByTimeAsync(999);
      expect(finished).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(finished).toBe(true);

      await expect(
        settleWithin(Promise.reject(new Error('gone')), 1000)
      ).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('seedBranchesFromReplyPreviews', () => {
  it('places a hover comment under its parent before the thread search returns', () => {
    const empty = (parentId: string) => ({
      rawMetas: [],
      inheritedMetas: [],
      metas: [],
      posts: {},
      parentId,
    });
    const seeded = seedBranchesFromReplyPreviews(
      {},
      empty,
      'reply-parent',
      [
        {
          identifier: 'reply-child',
          userName: 'Mugician',
          timestamp: 10,
          text: "You're welcome",
          isEncrypted: false,
          replies: [],
        },
      ],
      () => ({
        text: "You're welcome, full body",
        images: ['photo'],
        location: { identifier: 'reply-parent', service: 'DOCUMENT' },
      })
    );

    expect(
      seedBranchesFromReplyPreviews(
        seeded,
        empty,
        'reply-parent',
        [
          {
            identifier: 'reply-child',
            userName: 'Mugician',
            timestamp: 10,
            text: "You're welcome",
            isEncrypted: false,
            replies: [],
          },
        ],
        () => ({
          text: "You're welcome, full body",
          images: ['photo'],
          location: { identifier: 'reply-parent', service: 'DOCUMENT' },
        })
      )
    ).toBe(seeded);
    const firstPhoto = seedBranchesFromReplyPreviews(
      {},
      empty,
      'reply-parent',
      [
        {
          identifier: 'photo-reply',
          userName: 'Mugician',
          timestamp: 10,
          text: '',
          mediaLabel: 'Photo',
          isEncrypted: false,
          replies: [],
        },
      ]
    );
    expect(
      seedBranchesFromReplyPreviews(firstPhoto, empty, 'reply-parent', [
        {
          identifier: 'photo-reply',
          userName: 'Mugician',
          timestamp: 10,
          text: '',
          mediaLabel: 'Photo',
          isEncrypted: false,
          replies: [],
        },
      ])
    ).toBe(firstPhoto);
    expect(seeded['reply-parent']?.posts['reply-child']?.data).toMatchObject({
      text: "You're welcome, full body",
      images: ['photo'],
    });
    expect(
      seededReplyPost(
        {
          identifier: 'reply-child',
          userName: 'Mugician',
          timestamp: 10,
          text: "You're welcome",
          isEncrypted: false,
          replies: [],
        },
        'reply-parent'
      ).data.location
    ).toEqual({
      identifier: 'reply-parent',
      name: '',
      service: 'DOCUMENT',
    });
    expect(
      seededReplyPost(
        {
          identifier: 'reply-child',
          userName: 'Mugician',
          timestamp: 10,
          text: "You're welcome",
          isEncrypted: false,
          replies: [],
        },
        'reply-parent',
        { text: 'Full body, no location' }
      ).data
    ).toMatchObject({
      text: 'Full body, no location',
      location: { identifier: 'reply-parent', name: '', service: 'DOCUMENT' },
    });
  });
});

describe('direct-child reply filters', () => {
  it('treats a reply with no location as a direct child', () => {
    expect(isDirectReplyTo({ text: 'hi' }, 'POST_1')).toBe(true);
    expect(isTopLevelConversationReply({ text: 'hi' }, 'POST_1')).toBe(true);
    expect(
      isConversationChildOf(
        { text: 'hi' },
        'reply-a',
        'POST_1',
        new Set(['reply-b']),
        'reply-b'
      )
    ).toBe(false);
    expect(
      isConversationChildOf(
        { location: { identifier: 'reply-a' } },
        'reply-a',
        'POST_1'
      )
    ).toBe(true);
  });

  it('drops a resource that names itself as the parent', () => {
    expect(
      filterDirectChildMetas(
        [{ identifier: 'POST_1' }, { identifier: 'reply-a' }],
        {},
        'POST_1'
      ).map((meta) => meta.identifier)
    ).toEqual(['reply-a']);
  });

  it('keeps only replies whose location names this parent', () => {
    expect(
      filterDirectChildMetas(
        [{ identifier: 'reply-a' }, { identifier: 'reply-b' }],
        {
          'reply-a': {
            data: { location: { identifier: 'POST_1' } },
          },
          'reply-b': {
            data: { location: { identifier: 'reply-a' } },
          },
        },
        'POST_1'
      ).map((meta) => meta.identifier)
    ).toEqual(['reply-a']);
  });

  it('keeps search hits that have no identifier so reply counts stay accurate', () => {
    expect(
      dedupeReplyMetas([
        { name: 'alice', created: 10 },
        { name: 'bob', created: 20 },
        { name: 'alice', identifier: 'reply-a', created: 30 },
        { name: 'alice', identifier: 'reply-a', created: 30 },
      ])
    ).toHaveLength(3);
  });

  it('drops identifier-nested descendants from the same prefix page', () => {
    expect(
      excludeNestedSiblingMetas([
        { identifier: 'REPLY_POST_1_aaa' },
        { identifier: 'REPLY_POST_1_aaa_bbb' },
        { identifier: 'REPLY_POST_1_ccc' },
      ]).map((meta) => meta.identifier)
    ).toEqual(['REPLY_POST_1_aaa', 'REPLY_POST_1_ccc']);
  });

  it('groups prefix hits by the location parent so nested replies are not dropped', () => {
    const buckets = assignRepliesByLocation(
      [
        { identifier: 'reply-a' },
        { identifier: 'reply-b' },
        { identifier: 'reply-c' },
      ],
      {
        'reply-a': { data: { location: { identifier: 'POST_1' } } },
        'reply-b': { data: { location: { identifier: 'reply-a' } } },
        'reply-c': { data: { location: { identifier: 'reply-b' } } },
      },
      'POST_1'
    );

    expect(buckets.get('POST_1')?.map((meta) => meta.identifier)).toEqual([
      'reply-a',
    ]);
    expect(buckets.get('reply-a')?.map((meta) => meta.identifier)).toEqual([
      'reply-b',
    ]);
    expect(buckets.get('reply-b')?.map((meta) => meta.identifier)).toEqual([
      'reply-c',
    ]);
  });

  it('merges reply metas without dropping later pages', () => {
    expect(
      mergeReplyMetas(
        [{ identifier: 'reply-a' }],
        [{ identifier: 'reply-b' }, { identifier: 'reply-a' }]
      ).map((meta) => meta.identifier)
    ).toEqual(['reply-a', 'reply-b']);
  });

  it('combines location and identifier filters', () => {
    expect(
      refineChildMetas(
        [
          { identifier: 'reply-a' },
          { identifier: 'reply-a_nested' },
          { identifier: 'reply-b' },
        ],
        {
          'reply-a': { data: { location: { identifier: 'POST_1' } } },
          'reply-b': { data: { location: { identifier: 'reply-a' } } },
        },
        'POST_1'
      ).map((meta) => meta.identifier)
    ).toEqual(['reply-a']);
  });
});

describe('countDescendantReplies', () => {
  const branches = {
    POST_1: {
      metas: [{ identifier: 'reply-a' }, { identifier: 'reply-c' }],
    },
    'reply-a': {
      metas: [{ identifier: 'reply-b' }],
    },
    'reply-b': {
      metas: [{ identifier: 'reply-d' }],
    },
  };

  it('counts replies and replies to replies under a post', () => {
    expect(countDescendantReplies(branches, 'POST_1')).toBe(4);
  });

  it('counts only what is nested under that reply', () => {
    expect(countDescendantReplies(branches, 'reply-a')).toBe(2);
    expect(countDescendantReplies(branches, 'reply-b')).toBe(1);
    expect(countDescendantReplies(branches, 'reply-c')).toBe(0);
  });

  it('includes a reply published under a nested reply', () => {
    expect(
      countDescendantReplies(branches, 'POST_1', undefined, [
        { id: 'opt-1', parentId: 'reply-b' },
      ])
    ).toBe(5);
    expect(
      countDescendantReplies(branches, 'reply-a', undefined, [
        { id: 'opt-1', parentId: 'reply-b' },
      ])
    ).toBe(3);
  });

  it('drops a removed reply and the replies under it', () => {
    expect(
      countDescendantReplies(branches, 'POST_1', new Set(['reply-a']))
    ).toBe(1);
  });

  it('counts a just-published reply once when a preview kept its temp id', () => {
    // Cached while publishing, before the reply had its real identifier.
    rememberReplyPreviews('POST_9', [
      {
        identifier: 'optimistic-POST_9-1',
        userName: 'alice',
        timestamp: 1,
        text: 'hello',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const published = {
      POST_9: { metas: [{ identifier: 'reply-real' }] },
    };

    expect(
      countDescendantReplies(published, 'POST_9', undefined, [
        {
          id: 'optimistic-POST_9-1',
          parentId: 'POST_9',
          publishedId: 'reply-real',
        },
      ])
    ).toBe(1);
  });
});
