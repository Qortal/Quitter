import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildBody,
  buildDescription,
  commentIdentifier,
  deletedDescription,
  foreignParentKey,
  nameKey,
  ownerIdentifier,
  subjectIdentifier,
  threadKey,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import {
  fetchTqc1ReplyPublish,
  hasNoTqc1Replies,
  isTqc1Reply,
  rememberConversationRoot,
  rememberReplyChildren,
  resetTqc1Replies,
  tqc1RepliesUnder,
} from '../../utils/tqc1Replies';
import { withStandardReplies } from '../../utils/listReplyChildren';

const POST = 'q-post-abc-v1';
const OLDER_REPLY = 'q-reply-xyz-r1-v1';

let rows: Tqc1Row[] = [];
const bodies = new Map<string, unknown>();
const qortalRequest = vi.fn(async (request: Record<string, unknown>) => {
  if (request.action === 'SEARCH_QDN_RESOURCES') {
    const prefix = String(request.identifier);
    return rows.filter((row) => row.identifier.startsWith(prefix));
  }
  if (request.action === 'FETCH_QDN_RESOURCE') {
    const body = bodies.get(`${request.name}|${request.identifier}`);
    if (body === undefined) throw new Error('not found');
    return body;
  }
  throw new Error(`unexpected ${String(request.action)}`);
});

async function thread() {
  const S = await threadKey(tqc1Subjects.qdn('DOCUMENT', 'Alice', POST));
  const id = (P: string, C: string) => commentIdentifier(S, P, C);
  const row = async (
    name: string,
    identifier: string,
    created: number,
    text: string,
    to = 'alice'
  ): Promise<Tqc1Row> => ({
    name,
    identifier,
    created,
    size: 120,
    metadata: {
      description: buildDescription({ answersKey: await nameKey(to), text }),
    },
  });
  const olderKey = await foreignParentKey('DOCUMENT', 'Carol', OLDER_REPLY);
  return {
    S,
    onPost: id('0', 'first0000000'),
    answer: id('first0000000', 'answer000000'),
    onOlder: id(olderKey, 'older0000000'),
    hidden: id('0', 'hidden000000'),
    gone: id('0', 'gone00000000'),
    row,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  rows = [];
  bodies.clear();
  qortalRequest.mockClear();
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest =
    qortalRequest;
  resetTqc1Cache();
  resetTqc1Replies();
});

describe('tqc1Replies', () => {
  it('knows its own identifiers', async () => {
    const { onPost } = await thread();
    expect(isTqc1Reply(onPost)).toBe(true);
    expect(isTqc1Reply(POST)).toBe(false);
  });

  it('lists nothing, and searches nothing, for a post it has not placed', async () => {
    expect(await tqc1RepliesUnder(POST)).toEqual([]);
    expect(hasNoTqc1Replies(POST)).toBe(true);
    expect(qortalRequest).not.toHaveBeenCalled();
  });

  it("lists comments on a conversation's first post as its replies", async () => {
    const t = await thread();
    rows = [
      await t.row('bob', t.onPost, 2000, 'Nice post'),
      await t.row('bob', t.answer, 2100, 'Me again', 'bob'),
      await t.row('dan', t.onOlder, 2200, 'To Carol', 'carol'),
      await t.row('eve', t.hidden, 2300, 'Spam'),
      {
        name: 'fay',
        identifier: t.gone,
        created: 2400,
        size: 32,
        metadata: { description: deletedDescription() },
      },
      // Alice, who posted, hid eve's comment.
      {
        name: 'alice',
        identifier: ownerIdentifier(t.S),
        created: 2500,
        size: 32,
        metadata: { description: '~tqc1~~h:hidden000000~' },
      },
    ];
    rememberConversationRoot('Alice', POST);

    expect(await tqc1RepliesUnder(POST)).toEqual([
      { name: 'bob', identifier: t.onPost, created: 2000 },
    ]);
    // An answer to a comment goes under that comment.
    expect(await tqc1RepliesUnder(t.onPost)).toEqual([
      { name: 'bob', identifier: t.answer, created: 2100 },
    ]);
    expect(hasNoTqc1Replies(POST)).toBe(false);
    expect(
      qortalRequest.mock.calls.filter(
        ([request]) => request.action === 'SEARCH_QDN_RESOURCES'
      )
    ).toHaveLength(1);
  });

  it("leaves out comments hidden in the record's body, read once", async () => {
    const t = await thread();
    const owner = ownerIdentifier(t.S);
    rows = [
      await t.row('bob', t.onPost, 2000, 'Nice post'),
      await t.row('bob', t.answer, 2100, 'Me again', 'bob'),
      await t.row('eve', t.hidden, 2300, 'Spam'),
      // Alice's lists didn't fit her record's description.
      {
        name: 'alice',
        identifier: owner,
        created: 2500,
        size: 400,
        metadata: { description: '~tqc1~~+~' },
      },
    ];
    bodies.set(`alice|${owner}`, {
      tqc: 1,
      hidden: ['hidden000000', 'answer000000'],
      pinned: [],
      locked: false,
    });
    rememberConversationRoot('Alice', POST);

    expect(await tqc1RepliesUnder(POST)).toEqual([
      { name: 'bob', identifier: t.onPost, created: 2000 },
    ]);
    // Hidden at the second level too.
    expect(await tqc1RepliesUnder(t.onPost)).toEqual([]);
    expect(
      qortalRequest.mock.calls.filter(
        ([request]) => request.action === 'FETCH_QDN_RESOURCE'
      )
    ).toHaveLength(1);
  });

  it('places an answer to an older Torq reply under that reply', async () => {
    const t = await thread();
    rows = [await t.row('dan', t.onOlder, 2200, 'To Carol', 'carol')];
    rememberConversationRoot('Alice', POST);
    expect(await tqc1RepliesUnder(POST)).toEqual([]);

    const merged = await withStandardReplies(POST, [
      { name: 'Carol', identifier: OLDER_REPLY, created: 1500 },
    ]);
    expect(merged.map((meta) => meta.identifier)).toEqual([OLDER_REPLY]);
    expect(
      (await withStandardReplies(OLDER_REPLY, [])).map((m) => m.identifier)
    ).toEqual([t.onOlder]);
  });

  it('keeps comments out of group posts, whose replies are encrypted', async () => {
    const t = await thread();
    rows = [await t.row('bob', t.onPost, 2000, 'Nice post')];
    rememberConversationRoot('Alice', POST);
    expect(await withStandardReplies(POST, [], 7)).toEqual([]);
    expect(qortalRequest).not.toHaveBeenCalled();
  });

  it('keeps the Q-Apps a comment names in its words, not as cards', async () => {
    const t = await thread();
    const words =
      'qortal://APP/Subscreen and qortal://APP/NewPipe do differ. ' +
      'This one: qortal://APP/Q-Share/file/abc';
    rows = [
      await t.row('bob', t.onPost, 2000, words),
      await t.row('dan', t.gone, 2100, 'Nice post'),
    ];
    rememberConversationRoot('Alice', POST);
    await tqc1RepliesUnder(POST);

    const read = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.onPost,
    });
    expect(read.resource?.data).toMatchObject({
      text: words,
      // A deep link, such as one Q-Share file, is still a card.
      plainLinks: ['qortal://APP/Subscreen', 'qortal://APP/NewPipe'],
    });
    // Nothing to keep as text: no field.
    const plain = await fetchTqc1ReplyPublish({
      name: 'dan',
      identifier: t.gone,
    });
    expect(plain.resource?.data).toMatchObject({ text: 'Nice post' });
    expect(plain.resource?.data).not.toHaveProperty('plainLinks');
  });

  it('reads a comment as a reply to where it goes', async () => {
    const t = await thread();
    rows = [await t.row('bob', t.answer, 2100, 'Me again', 'bob')];
    rows.unshift(await t.row('bob', t.onPost, 2000, 'Nice post'));
    rememberConversationRoot('Alice', POST);
    await tqc1RepliesUnder(POST);
    await tqc1RepliesUnder(t.onPost);

    const top = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.onPost,
    });
    expect(top.hasResource).toBe(true);
    expect(top.resource?.qortalMetadata).toMatchObject({
      name: 'bob',
      identifier: t.onPost,
      service: 'COMMENT',
    });
    expect(top.resource?.data).toEqual({
      text: 'Nice post',
      timestamp: 2000,
      name: 'bob',
      location: { name: 'Alice', identifier: POST, service: 'DOCUMENT' },
    });
    const answer = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.answer,
    });
    expect(answer.resource?.data.location).toEqual({
      name: 'bob',
      identifier: t.onPost,
      service: 'COMMENT',
    });
    // Short texts are whole in the description: no download.
    expect(
      qortalRequest.mock.calls.filter(
        ([request]) => request.action === 'FETCH_QDN_RESOURCE'
      )
    ).toHaveLength(0);
    // Another name's copy of the identifier isn't the comment.
    expect(
      (await fetchTqc1ReplyPublish({ name: 'mallory', identifier: t.onPost }))
        .hasResource
    ).toBe(false);
  });

  it('downloads the body of a long comment, and shows its pictures', async () => {
    const t = await thread();
    const text = 'word '.repeat(80).trim();
    rows = [
      {
        name: 'bob',
        identifier: t.onPost,
        created: 2000,
        size: 900,
        metadata: {
          description: buildDescription({
            answersKey: await nameKey('alice'),
            hasMedia: true,
            text,
          }),
        },
      },
    ];
    bodies.set(
      `bob|${t.onPost}`,
      buildBody({
        text,
        media: [
          { service: 'IMAGE', identifier: 'pic-1', mimeType: 'image/png' },
          { service: 'VIDEO', name: 'Vid Maker', identifier: 'clip 1' },
        ],
      })
    );
    rememberConversationRoot('Alice', POST);
    await tqc1RepliesUnder(POST);

    const read = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.onPost,
    });
    expect(read.resource?.data.text).toBe(
      [
        text,
        'qortal://use-embed/IMAGE?name=bob&identifier=pic-1&service=IMAGE&mimeType=image%2Fpng',
        'qortal://VIDEO/Vid%20Maker/clip%201',
      ].join('\n\n')
    );
  });

  it("shows the start of a long comment whose body can't be read yet", async () => {
    const t = await thread();
    rows = [
      {
        name: 'bob',
        identifier: t.onPost,
        created: 2000,
        size: 900,
        metadata: {
          description: buildDescription({
            answersKey: await nameKey('alice'),
            text: 'word '.repeat(80),
          }),
        },
      },
    ];
    rememberConversationRoot('Alice', POST);
    await tqc1RepliesUnder(POST);
    // The start of the text is in the description: it shows that much.
    const read = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.onPost,
    });
    expect(read.resource?.data.text).toMatch(/^word word.*…$/);
  });

  it("opens a comment's own page from its thread's subject", async () => {
    const names = vi.fn(async () => Response.json({ name: 'Alice' }));
    vi.stubGlobal('fetch', names);
    const t = await thread();
    rows = [
      await t.row('bob', t.onPost, 2000, 'Nice post'),
      await t.row('bob', t.answer, 2100, 'Me again', 'bob'),
      {
        name: 'bob',
        identifier: subjectIdentifier(t.S),
        created: 1999,
        size: 120,
        metadata: {
          description: `~tqc1~~s~\n${tqc1Subjects.qdn('DOCUMENT', 'Alice', POST)}`,
        },
      },
    ];

    const read = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.answer,
    });
    expect(read.resource?.data.location).toEqual({
      name: 'bob',
      identifier: t.onPost,
      service: 'COMMENT',
    });
    const first = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.onPost,
    });
    // The subject keeps the name in lower case; Core has it as registered.
    expect(first.resource?.data.location).toEqual({
      name: 'Alice',
      identifier: POST,
      service: 'DOCUMENT',
    });
    expect(names).toHaveBeenCalledWith('/names/alice');
  });

  it("shows a comment in another app's thread on its own, with what it is about", async () => {
    const S = await threadKey(tqc1Subjects.qdn('VIDEO', 'Bob', 'clip-1'));
    const identifier = commentIdentifier(S, '0', 'onvideo00000');
    rows = [
      {
        name: 'cy',
        identifier,
        created: 3000,
        size: 120,
        metadata: {
          description: buildDescription({
            answersKey: await nameKey('bob'),
            text: 'Great video',
          }),
        },
      },
      {
        name: 'cy',
        identifier: subjectIdentifier(S),
        created: 2999,
        size: 120,
        metadata: {
          description: `~tqc1~~s~\n${tqc1Subjects.qdn('VIDEO', 'Bob', 'clip-1')}`,
        },
      },
    ];

    const read = await fetchTqc1ReplyPublish({ name: 'cy', identifier });
    expect(read.resource?.data).toEqual({
      text: 'Great video\n\nqortal://VIDEO/bob/clip-1',
      timestamp: 3000,
      name: 'cy',
    });
  });

  it('shows an answer to an older reply it has not seen under the first post', async () => {
    const t = await thread();
    rows = [
      await t.row('dan', t.onOlder, 2200, 'To Carol', 'carol'),
      {
        name: 'dan',
        identifier: subjectIdentifier(t.S),
        created: 2199,
        size: 120,
        metadata: {
          description: `~tqc1~~s~\n${tqc1Subjects.qdn('DOCUMENT', 'Alice', POST)}`,
        },
      },
    ];
    rememberConversationRoot('Alice', POST);
    const read = await fetchTqc1ReplyPublish({
      name: 'dan',
      identifier: t.onOlder,
    });
    expect(read.resource?.data.location).toEqual({
      name: 'Alice',
      identifier: POST,
      service: 'DOCUMENT',
    });

    // Once Carol's reply is listed, the answer finds it.
    resetTqc1Replies();
    rememberConversationRoot('Alice', POST);
    rememberReplyChildren(POST, [{ name: 'Carol', identifier: OLDER_REPLY }]);
    const placed = await fetchTqc1ReplyPublish({
      name: 'dan',
      identifier: t.onOlder,
    });
    expect(placed.resource?.data.location).toEqual({
      name: 'Carol',
      identifier: OLDER_REPLY,
      service: 'DOCUMENT',
    });
  });

  it('reads a deleted comment as gone', async () => {
    const t = await thread();
    rows = [
      {
        name: 'fay',
        identifier: t.gone,
        created: 2400,
        size: 32,
        metadata: { description: deletedDescription() },
      },
      {
        name: 'fay',
        identifier: subjectIdentifier(t.S),
        created: 2399,
        size: 120,
        metadata: {
          description: `~tqc1~~s~\n${tqc1Subjects.qdn('DOCUMENT', 'Alice', POST)}`,
        },
      },
    ];
    const read = await fetchTqc1ReplyPublish({
      name: 'fay',
      identifier: t.gone,
    });
    expect(read.hasResource).toBe(false);
  });
});

describe('tips on comments read as replies', () => {
  const SIGNATURE =
    '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';

  it("hands on the tip it carries, paid to the first post's author", async () => {
    const t = await thread();
    const tipped = await t.row('bob', t.onPost, 2000, 'Nice post');
    tipped.metadata = {
      description: buildDescription({
        answersKey: await nameKey('alice'),
        tip: { amountText: '5', signature: SIGNATURE },
        text: 'Nice post',
      }),
    };
    rows = [tipped, await t.row('dan', t.answer, 2100, 'Me too', 'bob')];
    bodies.set(
      `bob|${t.onPost}`,
      buildBody({
        text: 'Nice post',
        extras: { tip: { signature: SIGNATURE, amount: 5 } },
      })
    );
    rememberConversationRoot('Alice', POST);
    await tqc1RepliesUnder(POST);
    await tqc1RepliesUnder(t.onPost);
    const top = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.onPost,
    });
    expect(top.resource?.data.tip).toEqual({
      signature: SIGNATURE,
      amount: 5,
      publisher: 'Alice',
    });
    const plain = await fetchTqc1ReplyPublish({
      name: 'dan',
      identifier: t.answer,
    });
    expect(plain.resource?.data).not.toHaveProperty('tip');
  });

  it('hands on no tip when the body disagrees with the description', async () => {
    const t = await thread();
    rows = [
      {
        ...(await t.row('bob', t.onPost, 2000, 'Nice post')),
        metadata: {
          description: buildDescription({
            tip: { amountText: '5', signature: SIGNATURE },
            text: 'Nice post',
          }),
        },
      },
    ];
    bodies.set(
      `bob|${t.onPost}`,
      buildBody({
        text: 'Nice post',
        extras: { tip: { signature: SIGNATURE, amount: 50 } },
      })
    );
    rememberConversationRoot('Alice', POST);
    await tqc1RepliesUnder(POST);
    const top = await fetchTqc1ReplyPublish({
      name: 'bob',
      identifier: t.onPost,
    });
    expect(top.resource?.data).not.toHaveProperty('tip');
  });
});
