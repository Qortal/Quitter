import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({}));
vi.mock('../../utils/olderComments', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/olderComments')>();
  return {
    ...actual,
    loadOlderComments: vi.fn(),
    fetchOlderTexts: vi.fn(),
  };
});
vi.mock('../../utils/qtubeStats', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/qtubeStats')>();
  return {
    ...actual,
    loadQTubeSuperLikers: vi.fn(),
    loadQTubeSuperLikeMessage: vi.fn(),
  };
});

import {
  buildDescription,
  commentIdentifier,
  foreignParentKey,
  nameKey,
  threadKey,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import {
  carriedReplyTarget,
  fetchBroughtReplyPublish,
  fetchTqc1ReplyPublish,
  hasNoTqc1Replies,
  isBroughtReply,
  rememberConversationRoot,
  replyServiceOf,
  resetTqc1Replies,
  tqc1RepliesUnder,
} from '../../utils/tqc1Replies';
import {
  fetchOlderTexts,
  loadOlderComments,
  threadQTubeRows,
} from '../../utils/olderComments';
import {
  loadQTubeSuperLikeMessage,
  loadQTubeSuperLikers,
  type QTubeSuperLike,
} from '../../utils/qtubeStats';
import {
  carriedQTubeVideo,
  postConversation,
} from '../../utils/postConversation';
import {
  commentHashtags,
  publishCarriedReply,
} from '../../utils/carriedReplies';
import {
  pendingCachedReplyChildren,
  primeReplyChildren,
  readCachedReplyChildren,
} from '../../utils/listReplyChildren';
import { fetchPublishJson } from '../../utils/fetchPublishJson';
import { ENTITY_REPLY } from '../../constants/qdn';

const CHANNEL = 'Stonecrow';
const VIDEO = 'qtube_vid_jason-crowe_abc123_metadata';
const POSTER = 'Alice';
const POST = 'q-post-video-v1';
const PREFIX = `qc_v1_qtube_${'h'.repeat(20)}_`;
const OLDER = `${PREFIX}base_AAAAAAA`;
const OLDER_ANSWER = `${PREFIX}reply_AAAAAA_BBBBBBB`;
const SUPER_LIKE = `qtube_superlike_${'h'.repeat(20)}_SLxxxx1`;
const QUIET_SUPER_LIKE = `qtube_superlike_${'h'.repeat(20)}_QUIET01`;
const SUPER_LIKE_ANSWER = `${PREFIX}reply_Lxxxx1_CCCCCCC`;
const SUBJECT = tqc1Subjects.qdn('DOCUMENT', CHANNEL, VIDEO);
const CARRIED = { subject: SUBJECT, publisher: CHANNEL };
const VIDEO_LINK = `qortal://APP/Q-Tube/video/${CHANNEL}/${VIDEO}`;

let rows: Tqc1Row[] = [];
const bodies = new Map<string, unknown>();
const qortalRequest = vi.fn(async (request: Record<string, unknown>) => {
  if (request.action === 'SEARCH_QDN_RESOURCES') {
    const prefix = String(request.identifier);
    return rows.filter((row) => row.identifier.startsWith(prefix));
  }
  if (String(request.action).startsWith('PUBLISH_')) return {};
  const body = bodies.get(`${request.name}|${request.identifier}`);
  if (request.action === 'FETCH_QDN_RESOURCE' && body !== undefined) {
    return body;
  }
  throw new Error(`unexpected ${String(request.action)}`);
});

const superLikes: QTubeSuperLike[] = [
  { name: 'siddi', identifier: SUPER_LIKE, amount: 10, created: 1200 },
  { name: 'quiet', identifier: QUIET_SUPER_LIKE, amount: 2, created: 1250 },
];
const messages: Record<string, string> = {
  [SUPER_LIKE]: 'Great show',
  [QUIET_SUPER_LIKE]: '',
};
const olderTexts: Record<string, string> = {
  [OLDER]: 'First!',
  [OLDER_ANSWER]: 'Agreed',
  [SUPER_LIKE_ANSWER]: 'Thank you siddi',
};

async function threads() {
  const S2 = await threadKey(SUBJECT);
  const S1 = await threadKey(tqc1Subjects.qdn('DOCUMENT', POSTER, POST));
  const olderKey = await foreignParentKey('BLOG_COMMENT', 'bob', OLDER);
  const dave = commentIdentifier(S2, '0', 'dave00000000');
  const erin = commentIdentifier(S2, 'dave00000000', 'erin00000000');
  const frank = commentIdentifier(S2, olderKey, 'frank0000000');
  const gina = commentIdentifier(S1, '0', 'gina00000000');
  const row = async (
    name: string,
    identifier: string,
    created: number,
    text: string,
    to: string,
    app?: string
  ): Promise<Tqc1Row> => ({
    name,
    identifier,
    created,
    size: 120,
    metadata: {
      description: buildDescription({
        app,
        answersKey: await nameKey(to),
        text,
      }),
    },
  });
  rows = [
    await row('dave', dave, 1400, 'Love this one', CHANNEL, 'Q-Tube'),
    await row('erin', erin, 1500, 'Same', 'dave', 'Torq'),
    await row('frank', frank, 1600, 'Welcome bob', 'bob'),
    await row('gina', gina, 1700, 'Nice post', POSTER),
  ];
  return { S1, S2, dave, erin, frank, gina, olderKey };
}

beforeEach(() => {
  rows = [];
  bodies.clear();
  qortalRequest.mockClear();
  vi.stubGlobal('qortalRequest', qortalRequest);
  resetTqc1Cache();
  resetTqc1Replies();
  vi.mocked(loadOlderComments).mockResolvedValue(
    threadQTubeRows(
      [
        { name: 'bob', identifier: OLDER, created: 1000 },
        { name: 'carol', identifier: OLDER_ANSWER, created: 1100 },
        { name: 'WINNER', identifier: SUPER_LIKE_ANSWER, created: 1300 },
      ],
      PREFIX
    )
  );
  vi.mocked(fetchOlderTexts).mockImplementation(async (comments) => {
    const texts = new Map<string, string>();
    for (const comment of comments) {
      const text = olderTexts[comment.identifier];
      if (text) texts.set(`${comment.name}|${comment.identifier}`, text);
    }
    return texts;
  });
  vi.mocked(loadQTubeSuperLikers).mockResolvedValue(superLikes);
  vi.mocked(loadQTubeSuperLikeMessage).mockImplementation(
    async (_name, identifier) => messages[identifier] ?? ''
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const ids = (list: Array<{ identifier: string }>) =>
  list.map((item) => item.identifier);

describe('a post that carries a SubWire article’s conversation', () => {
  it('opens a comment written in SubWire on its article, from its label', async () => {
    const author = 'Simon James';
    const article = '7l1NGsWiY0SgPb-abc123';
    const subject = tqc1Subjects.qdn('DOCUMENT', author, article);
    const zed = commentIdentifier(
      await threadKey(subject),
      '0',
      'zed000000000'
    );
    rows = [
      {
        name: 'zed',
        identifier: zed,
        created: 1500,
        size: 120,
        metadata: {
          description: buildDescription({
            app: 'SubWire',
            answersKey: await nameKey(author),
            text: 'Written in SubWire',
          }),
        },
      },
    ];
    rememberConversationRoot(POSTER, 'q-post-article', {
      subject,
      publisher: author,
    });

    expect(ids(await tqc1RepliesUnder('q-post-article'))).toEqual([zed]);
    const read = await fetchTqc1ReplyPublish({ name: 'zed', identifier: zed });
    expect(read.resource?.data).toMatchObject({
      text: 'Written in SubWire',
      app: 'SubWire',
      appLink: `qortal://APP/SubWire/article/Simon%20James/${article}`,
    });
  });
});

describe('a post that carries a Q-Tube video’s conversation', () => {
  it('lists the video’s comments, older comments and SuperLikes as its replies', async () => {
    const { dave, gina } = await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);

    expect(hasNoTqc1Replies(POST)).toBe(false);
    const listed = ids(await tqc1RepliesUnder(POST));
    // The post's own comment, then the video's.
    expect(listed).toEqual([gina, dave, OLDER, SUPER_LIKE]);
    // A SuperLike that says nothing and has no answer isn't a reply.
    expect(listed).not.toContain(QUIET_SUPER_LIKE);
    expect(vi.mocked(loadOlderComments).mock.calls[0][0]).toEqual({
      app: 'Q-Tube',
      metadataIdentifier: VIDEO,
      channel: CHANNEL,
    });
  });

  it('lists nothing of the video once the post carries nothing', async () => {
    const { gina } = await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    rememberConversationRoot(POSTER, POST, null);
    expect(ids(await tqc1RepliesUnder(POST))).toEqual([gina]);
  });

  it('puts each answer under what it answers, in either format', async () => {
    const { dave, erin, frank } = await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    await tqc1RepliesUnder(POST);

    expect(ids(await tqc1RepliesUnder(OLDER))).toEqual([OLDER_ANSWER, frank]);
    expect(ids(await tqc1RepliesUnder(SUPER_LIKE))).toEqual([
      SUPER_LIKE_ANSWER,
    ]);
    expect(ids(await tqc1RepliesUnder(dave))).toEqual([erin]);
  });

  it('leaves out what the channel hid in its record’s body', async () => {
    const { S2, dave, gina } = await threads();
    const owner = `tqc1-${S2}-owner`;
    rows.push({
      name: CHANNEL,
      identifier: owner,
      created: 1800,
      size: 400,
      metadata: { description: '~tqc1~~+~' },
    });
    bodies.set(`${CHANNEL}|${owner}`, {
      tqc: 1,
      hidden: ['erin00000000', 'frank0000000'],
      pinned: [],
      locked: false,
    });
    rememberConversationRoot(POSTER, POST, CARRIED);

    expect(ids(await tqc1RepliesUnder(POST))).toEqual([
      gina,
      dave,
      OLDER,
      SUPER_LIKE,
    ]);
    expect(ids(await tqc1RepliesUnder(OLDER))).toEqual([OLDER_ANSWER]);
    expect(await tqc1RepliesUnder(dave)).toEqual([]);
    expect(
      qortalRequest.mock.calls.filter(
        ([request]) => request.action === 'FETCH_QDN_RESOURCE'
      )
    ).toHaveLength(1);
  });

  it('reads the video’s comments as replies, saying which app wrote them', async () => {
    const { dave, erin, frank } = await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    await tqc1RepliesUnder(POST);
    await tqc1RepliesUnder(OLDER);
    await tqc1RepliesUnder(dave);

    const top = await fetchTqc1ReplyPublish({ name: 'dave', identifier: dave });
    // Listed under any post that carries the video; read on its own, it
    // names the post that listed it, so a reply's page can go up to it.
    expect(top.resource?.data).toEqual({
      text: 'Love this one',
      timestamp: 1400,
      name: 'dave',
      app: 'Q-Tube',
      // Its label opens the video it was written on, in Q-Tube.
      appLink: VIDEO_LINK,
      location: { name: POSTER, identifier: POST, service: 'DOCUMENT' },
    });
    const answer = await fetchTqc1ReplyPublish({ name: 'erin', identifier: erin });
    expect(answer.resource?.data).toMatchObject({
      location: { name: 'dave', identifier: dave, service: 'COMMENT' },
    });
    // Written in Torq: no label.
    expect(answer.resource?.data).not.toHaveProperty('app');
    const toOlder = await fetchTqc1ReplyPublish({
      name: 'frank',
      identifier: frank,
    });
    expect(toOlder.resource?.data).toMatchObject({
      location: { name: 'bob', identifier: OLDER, service: 'BLOG_COMMENT' },
    });
  });

  it('reads Q-Tube’s own comments and SuperLikes as replies', async () => {
    await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    await tqc1RepliesUnder(POST);
    await tqc1RepliesUnder(OLDER);
    await tqc1RepliesUnder(SUPER_LIKE);

    expect(isBroughtReply(OLDER)).toBe(true);
    expect(replyServiceOf(OLDER)).toBe('BLOG_COMMENT');
    const older = await fetchPublishJson({
      name: 'bob',
      service: 'DOCUMENT',
      identifier: OLDER,
    });
    expect(older.resource?.qortalMetadata).toMatchObject({
      name: 'bob',
      identifier: OLDER,
      service: 'BLOG_COMMENT',
    });
    expect(older.resource?.data).toEqual({
      text: 'First!',
      timestamp: 1000,
      name: 'bob',
      app: 'Q-Tube',
      appLink: VIDEO_LINK,
      location: { name: POSTER, identifier: POST, service: 'DOCUMENT' },
    });
    const answer = await fetchBroughtReplyPublish({
      name: 'carol',
      identifier: OLDER_ANSWER,
    });
    expect(answer.resource?.data).toMatchObject({
      text: 'Agreed',
      location: { name: 'bob', identifier: OLDER, service: 'BLOG_COMMENT' },
    });
    const superLike = await fetchBroughtReplyPublish({
      name: 'siddi',
      identifier: SUPER_LIKE,
    });
    expect(superLike.resource?.data).toEqual({
      text: 'Great show',
      timestamp: 1200,
      name: 'siddi',
      app: 'Q-Tube',
      appLink: VIDEO_LINK,
      qtubeSuperLike: { amount: 10, to: CHANNEL },
      location: { name: POSTER, identifier: POST, service: 'DOCUMENT' },
    });
    // Someone else's name on it: not this comment.
    expect(
      (await fetchBroughtReplyPublish({ name: 'mallory', identifier: OLDER }))
        .hasResource
    ).toBe(false);
  });

  it('keeps the Q-Apps a Q-Tube comment names in its words', async () => {
    const said = olderTexts[OLDER_ANSWER];
    olderTexts[OLDER_ANSWER] = 'Agreed, qortal://APP/NewPipe shows it too';
    try {
      await threads();
      rememberConversationRoot(POSTER, POST, CARRIED);
      await tqc1RepliesUnder(POST);
      await tqc1RepliesUnder(OLDER);
      const answer = await fetchBroughtReplyPublish({
        name: 'carol',
        identifier: OLDER_ANSWER,
      });
      expect(answer.resource?.data).toMatchObject({
        text: 'Agreed, qortal://APP/NewPipe shows it too',
        plainLinks: ['qortal://APP/NewPipe'],
      });
    } finally {
      olderTexts[OLDER_ANSWER] = said;
    }
  });

  it('says where a reply goes, for the post and for each kind of comment', async () => {
    const { dave } = await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    await tqc1RepliesUnder(POST);

    expect(carriedReplyTarget(POST)).toEqual({
      subject: SUBJECT,
      publisher: CHANNEL,
      parent: { kind: 'post', poster: POSTER },
    });
    expect(carriedReplyTarget(dave)?.parent).toEqual({
      kind: 'comment',
      C: 'dave00000000',
      name: 'dave',
    });
    expect(carriedReplyTarget(OLDER)?.parent).toEqual({
      kind: 'foreign',
      service: 'BLOG_COMMENT',
      name: 'bob',
      identifier: OLDER,
    });
    expect(carriedReplyTarget('some-other-post')).toBeNull();
  });

  it('lists a post’s replies again once its body says it carries a conversation', async () => {
    const { gina } = await threads();
    rememberConversationRoot(POSTER, POST);
    primeReplyChildren(ENTITY_REPLY, POST, [], Date.now() + 60_000);
    await pendingCachedReplyChildren(ENTITY_REPLY, POST);
    expect(ids(readCachedReplyChildren(ENTITY_REPLY, POST) ?? [])).toEqual([
      gina,
    ]);
    rememberConversationRoot(POSTER, POST, CARRIED);
    expect(readCachedReplyChildren(ENTITY_REPLY, POST)).toBeUndefined();
  });
});

describe('a reply written in Torq in a carried conversation', () => {
  const published = () =>
    qortalRequest.mock.calls
      .map(([request]) => request)
      .filter((request) => String(request.action).startsWith('PUBLISH'));

  const comments = (request: Record<string, unknown>) =>
    (request.resources as Array<Record<string, unknown>> | undefined) ?? [
      request,
    ];

  it('goes into the video’s thread, answering the channel and naming the poster', async () => {
    const { S2 } = await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    const identifier = await publishCarriedReply({
      parentId: POST,
      userName: 'Zed',
      content: { text: 'Nice one @{Bob} #Music', media: [] },
      publish: (request) => qortalRequest(request),
    });

    expect(identifier).toMatch(new RegExp(`^tqc1-${S2}-0-[a-z0-9]{12}$`));
    const [request] = published();
    const comment = comments(request).find(
      (resource) => resource.identifier === identifier
    )!;
    expect(comment.service).toBe('COMMENT');
    expect(comment.name).toBe('Zed');
    const description = String(comment.description);
    expect(description).toContain('~a:Torq~');
    expect(description).toContain(`~r:${await nameKey(CHANNEL)}~`);
    expect(description).toContain(`~@:${await nameKey(POSTER)}~`);
    expect(description).toContain(`~@:${await nameKey('Bob')}~`);
    expect(description).toContain('~t:music~');
    expect(description.split('\n')[1]).toBe('Nice one @Bob #Music');
  });

  it('answers an older Q-Tube comment with its key and its QDN name', async () => {
    const { S2 } = await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    await tqc1RepliesUnder(POST);
    const identifier = await publishCarriedReply({
      parentId: OLDER,
      userName: 'Zed',
      content: { text: 'Hi bob' },
      publish: (request) => qortalRequest(request),
    });

    const key = await foreignParentKey('BLOG_COMMENT', 'bob', OLDER);
    expect(identifier).toMatch(new RegExp(`^tqc1-${S2}-${key}-`));
    const comment = comments(published()[0]).find(
      (resource) => resource.identifier === identifier
    )!;
    const body = JSON.parse(atob(String(comment.data64)));
    expect(body.parent).toEqual({
      service: 'BLOG_COMMENT',
      name: 'bob',
      identifier: OLDER,
    });
    expect(String(comment.description)).toContain(
      `~r:${await nameKey('bob')}~`
    );
  });

  it('stays a Torq reply with pictures, or under a post that carries nothing', async () => {
    await threads();
    rememberConversationRoot(POSTER, POST, CARRIED);
    expect(
      await publishCarriedReply({
        parentId: POST,
        userName: 'Zed',
        content: { text: 'Look', media: [{ type: 'image' }] },
      })
    ).toBeNull();
    rememberConversationRoot('Bea', 'q-post-plain-v1', null);
    expect(
      await publishCarriedReply({
        parentId: 'q-post-plain-v1',
        userName: 'Zed',
        content: { text: 'Hello' },
      })
    ).toBeNull();
    expect(published()).toEqual([]);
  });

  it('finds at most three hashtags, without the #', () => {
    expect(commentHashtags('#One #two #Three #four #one')).toEqual([
      'one',
      'two',
      'three',
    ]);
  });
});

describe('postConversation', () => {
  it('reads the conversation a post names', () => {
    expect(
      postConversation({
        text: 'Read this',
        conversation: { subject: 'DOCUMENT:bob\nq-share-1', publisher: 'Bob' },
      })
    ).toEqual({ subject: 'DOCUMENT:bob\nq-share-1', publisher: 'Bob' });
  });

  it('carries a Q-Tube video shown as its card, as cards always did', () => {
    const carried = postConversation({
      text: 'Watch',
      videos: [
        { name: CHANNEL, identifier: VIDEO, service: 'DOCUMENT', display: 'card' },
      ],
    });
    expect(carried).toEqual({ subject: SUBJECT, publisher: CHANNEL });
    expect(carriedQTubeVideo(carried)).toEqual({
      channel: CHANNEL,
      metadataIdentifier: VIDEO,
    });
  });

  it('carries nothing for just the video, a reply, a group post or a Rev', () => {
    const video = { name: CHANNEL, identifier: VIDEO, service: 'DOCUMENT' };
    expect(postConversation({ text: '', videos: [video] })).toBeNull();
    const card = { ...video, display: 'card' };
    expect(
      postConversation({
        text: '',
        videos: [card],
        location: { name: 'x', identifier: 'y' },
      })
    ).toBeNull();
    expect(postConversation({ text: '', videos: [card], groupId: 7 })).toBeNull();
    expect(
      postConversation({ text: '', videos: [{ ...card, source: 'rev' }] })
    ).toBeNull();
    expect(
      carriedQTubeVideo({ subject: 'PLAYLIST:bob\nqtube_playlist_x_1' })
    ).toBeNull();
  });
});
