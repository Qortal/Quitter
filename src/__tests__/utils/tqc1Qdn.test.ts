import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDescription,
  buildSubjectRecord,
  commentIdentifier,
  foreignParentKey,
  nameKey,
  parseDescription,
  threadKey,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';
import {
  deleteTqc1Comment,
  editTqc1Comment,
  editTqc1CommentText,
  fetchMissingBodies,
  fetchThreadRows,
  fetchTqc1BodyIfThere,
  flattenTqc1,
  addTqc1Pending,
  invalidateTqc1Thread,
  listsSubjectRecord,
  loadTqc1Thread,
  markTqc1Pending,
  owedTqc1SubjectRecord,
  peekThreadRows,
  prepareTqc1Comment,
  publishOwedTqc1SubjectRecord,
  publishTqc1Comment,
  resetTqc1Cache,
  sendResourcesReportingFailures,
  settleOwedTqc1SubjectRecord,
  utf8ToBase64,
} from '../../utils/tqc1Qdn';

const POST = tqc1Subjects.qdn(
  'DOCUMENT',
  'Alice',
  'MhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-AbCdEfGhIjKlMnO-v1'
);

let searchRows: Tqc1Row[] = [];
let bodies: Record<string, unknown> = {};
/** Hub's answers to the next publishes, in turn; true once they run out. */
let publishAnswers: unknown[] = [];
const request = vi.fn(async (params: Record<string, unknown>) => {
  if (params.action === 'SEARCH_QDN_RESOURCES') return searchRows;
  if (params.action === 'FETCH_QDN_RESOURCE') {
    return bodies[`${params.name}|${params.identifier}`];
  }
  if (String(params.action).startsWith('PUBLISH') && publishAnswers.length) {
    const answer = publishAnswers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  }
  return true;
});

beforeEach(() => {
  resetTqc1Cache();
  searchRows = [];
  bodies = {};
  publishAnswers = [];
  request.mockClear();
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = request;
});

afterEach(() => {
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
});

const publishes = () =>
  request.mock.calls
    .map(([params]) => params)
    .filter((p) => String(p.action).startsWith('PUBLISH'));

describe('publishing tqc1 comments', () => {
  it('publishes the subject record with the first comment of a thread', async () => {
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'First!',
      subjectPublisher: 'Alice',
    });
    const [call] = publishes();
    expect(call.action).toBe('PUBLISH_MULTIPLE_QDN_RESOURCES');
    const resources = call.resources as Record<string, string>[];
    expect(resources.map((r) => r.identifier)).toEqual([
      published.identifier,
      `tqc1-${published.S}-subject`,
    ]);
    expect(resources[0].service).toBe('COMMENT');
    // Torq names itself, so other apps can label the comment.
    expect(resources[0].description).toBe(
      `~tqc1~~a:Torq~~r:${await nameKey('Alice')}~\nFirst!`
    );
    expect(atob(resources[0].data64)).toBe('{"tqc":1,"text":"First!"}');

    // Search doesn't list it yet; the thread shows it anyway.
    const { tree } = await loadTqc1Thread(POST, { fresh: true });
    expect(tree.comments.map((c) => c.text)).toEqual(['First!']);
    expect(tree.hasSubjectRecord).toBe(true);
  });

  it('publishes one resource when the thread already has its record', async () => {
    const S = await threadKey(POST);
    searchRows = [
      {
        name: 'Carol',
        identifier: `tqc1-${S}-subject`,
        created: 1,
        metadata: { description: `~tqc1~~s~\n${POST}` },
      },
    ];
    await publishTqc1Comment({ subject: POST, myName: 'Bob', text: 'Hi' });
    const [call] = publishes();
    expect(call.action).toBe('PUBLISH_QDN_RESOURCE');
    expect(call.service).toBe('COMMENT');
  });

  it('answers an older-format reply with its key and author', async () => {
    const reply = {
      kind: 'foreign' as const,
      service: 'DOCUMENT',
      name: 'Dave',
      identifier: 'MhNiRYdzkaP9dz-Tj2WBN-AAAAAAAAAAAAAA-BBBBBBBBBBBBBBB-v1',
    };
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'Answer',
      parent: reply,
    });
    const key = await foreignParentKey(
      reply.service,
      reply.name,
      reply.identifier
    );
    expect(published.identifier).toBe(
      commentIdentifier(published.S, key, published.C)
    );
    const resources = publishes()[0].resources as Record<string, string>[];
    expect(parseDescription(resources[0].description)?.answers).toBe(
      await nameKey('Dave')
    );
    expect(JSON.parse(atob(resources[0].data64)).parent).toEqual({
      service: 'DOCUMENT',
      name: 'Dave',
      identifier: reply.identifier,
    });
    const { tree } = await loadTqc1Thread(POST, {
      fresh: true,
      foreignParents: new Set([key]),
    });
    expect(tree.foreignAnswers.get(key)?.[0].text).toBe('Answer');
  });

  it('stops using its own copy once search lists the comment', async () => {
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'Hello',
    });
    searchRows = [
      {
        ...published.row,
        metadata: { description: '~tqc1~\nHello from search' },
      },
    ];
    const { tree } = await loadTqc1Thread(POST, { fresh: true });
    expect(tree.comments.map((c) => c.text)).toEqual(['Hello from search']);
  });

  it('shows an edit and a delete before search catches up', async () => {
    const S = await threadKey(POST);
    const identifier = commentIdentifier(S, '0', 'aaaaaaaaaaaa');
    searchRows = [
      {
        name: 'Bob',
        identifier,
        created: Date.now() - 100_000,
        size: 64,
        metadata: { description: '~tqc1~\nold text' },
      },
    ];
    await editTqc1Comment({
      subject: POST,
      myName: 'Bob',
      identifier,
      created: searchRows[0].created!,
      text: 'new text',
    });
    let { tree } = await loadTqc1Thread(POST, { fresh: true });
    expect(tree.comments[0].text).toBe('new text');
    expect(tree.comments[0].updated).not.toBeNull();

    await deleteTqc1Comment({
      subject: POST,
      myName: 'Bob',
      identifier,
      created: searchRows[0].created!,
    });
    ({ tree } = await loadTqc1Thread(POST, { fresh: true }));
    expect(tree.comments[0].deleted).toBe(true);
    expect(tree.count).toBe(0);
  });
});

describe('keeping a change until search lists it', () => {
  const T0 = Date.UTC(2026, 11, 14, 12, 0, 0);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Bob's new comment, listed by search as Core has it. */
  const publishListed = async (text: string) => {
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text,
    });
    const listed: Tqc1Row = {
      ...published.row,
      metadata: { description: `~tqc1~\n${text}` },
    };
    searchRows = [listed];
    bodies[`Bob|${published.identifier}`] = { tqc: 1, text };
    return { ...published, listed };
  };

  const firstComment = async () =>
    (await loadTqc1Thread(POST, { fresh: true })).tree.comments[0];

  it('keeps an edit made 20 s after posting while search lists the old words', async () => {
    const { identifier, listed } = await publishListed('First words');
    vi.setSystemTime(T0 + 20_000);
    await editTqc1CommentText({
      myName: 'Bob',
      identifier,
      text: 'Second words',
    });

    // Search still lists the comment as first posted, less than a minute older.
    vi.setSystemTime(T0 + 25_000);
    let comment = await firstComment();
    expect(comment.text).toBe('Second words');
    expect(comment.updated).toBe(T0 + 20_000);

    // Search lists the edit (Core dated it a moment later): its row is used.
    searchRows = [
      {
        ...listed,
        updated: T0 + 21_500,
        metadata: { description: '~tqc1~\nSecond words, as listed' },
      },
    ];
    comment = await firstComment();
    expect(comment.text).toBe('Second words, as listed');
    expect(comment.updated).toBe(T0 + 21_500);
  });

  it('keeps a second edit while search lists the first one', async () => {
    const { identifier, listed } = await publishListed('First words');
    searchRows = [
      {
        ...listed,
        updated: T0 + 30_000,
        metadata: { description: '~tqc1~\nSecond words' },
      },
    ];
    bodies[`Bob|${identifier}`] = { tqc: 1, text: 'Second words' };
    vi.setSystemTime(T0 + 40_000);
    await editTqc1CommentText({
      myName: 'Bob',
      identifier,
      text: 'Third words',
    });

    vi.setSystemTime(T0 + 45_000);
    let comment = await firstComment();
    expect(comment.text).toBe('Third words');

    // Core's clock a few seconds behind this one still counts as listed.
    searchRows = [
      {
        ...listed,
        updated: T0 + 37_000,
        metadata: { description: '~tqc1~\nThird words, as listed' },
      },
    ];
    comment = await firstComment();
    expect(comment.text).toBe('Third words, as listed');
    expect(comment.updated).toBe(T0 + 37_000);
  });

  it('keeps a delete made 20 s after posting while search lists the comment', async () => {
    const { identifier, listed } = await publishListed('Gone soon');
    vi.setSystemTime(T0 + 20_000);
    await deleteTqc1Comment({
      subject: POST,
      myName: 'Bob',
      identifier,
      created: listed.created!,
      // Signing takes a while: the delete is dated when it was sent.
      publish: async () => {
        vi.setSystemTime(T0 + 32_000);
      },
    });

    vi.setSystemTime(T0 + 33_000);
    let comment = await firstComment();
    expect(comment.deleted).toBe(true);
    expect(comment.updated).toBe(T0 + 20_000);

    searchRows = [
      {
        ...listed,
        size: 32,
        updated: T0 + 21_000,
        metadata: { description: '~tqc1~~x~' },
      },
    ];
    comment = await firstComment();
    expect(comment.deleted).toBe(true);
    expect(comment.updated).toBe(T0 + 21_000);
  });

  it('drops a new comment once search lists it, as before', async () => {
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'Hello',
    });
    vi.setSystemTime(T0 + 5_000);
    expect((await firstComment()).text).toBe('Hello');

    // Core dates it by its own clock, up to a minute earlier than this one.
    searchRows = [
      {
        ...published.row,
        created: T0 - 50_000,
        metadata: { description: '~tqc1~\nHello, as listed' },
      },
    ];
    const comment = await firstComment();
    expect(comment.text).toBe('Hello, as listed');
    expect(comment.created).toBe(T0 - 50_000);
  });

  it('lets a change go after ten minutes even when search never lists it', async () => {
    const { identifier } = await publishListed('First words');
    vi.setSystemTime(T0 + 20_000);
    await editTqc1CommentText({
      myName: 'Bob',
      identifier,
      text: 'Second words',
    });

    vi.setSystemTime(T0 + 20_000 + 10 * 60_000 - 1);
    expect((await firstComment()).text).toBe('Second words');
    vi.setSystemTime(T0 + 20_000 + 10 * 60_000 + 1);
    expect((await firstComment()).text).toBe('First words');
  });
});

describe('editing only the words of a comment', () => {
  it('keeps the app, who it answers, its pictures and where it goes', async () => {
    const S = await threadKey(POST);
    const identifier = commentIdentifier(S, '0', 'qqqqqqqqqqqq');
    const answers = await nameKey('Alice');
    const named = await nameKey('Carol');
    searchRows = [
      {
        name: 'Bob',
        identifier,
        created: Date.now() - 100_000,
        size: 300,
        metadata: {
          description: `~tqc1~~a:Q-Tube~~r:${answers}~~@:${named}~~m~\nold words`,
        },
      },
    ];
    const parent = { service: 'BLOG_COMMENT', name: 'Dan', identifier: 'qc_x' };
    const media = [{ service: 'IMAGE', identifier: 'pic', name: 'Bob' }];
    bodies[`Bob|${identifier}`] = {
      tqc: 1,
      text: 'old words',
      parent,
      media,
      extra: 'kept',
    };

    await editTqc1CommentText({
      myName: 'bob',
      identifier,
      text: 'new words for @Eve',
      mentions: ['Eve'],
    });

    const [call] = publishes();
    expect(call.service).toBe('COMMENT');
    expect(call.name).toBe('Bob');
    expect(call.identifier).toBe(identifier);
    const description = parseDescription(call.description)!;
    expect(description.app).toBe('Q-Tube');
    expect(description.answers).toBe(answers);
    expect(description.mentions).toEqual([named, await nameKey('Eve')]);
    expect(description.hasMedia).toBe(true);
    expect(description.text).toBe('new words for @Eve');
    const body = JSON.parse(atob(String(call.data64)));
    expect(body).toMatchObject({
      tqc: 1,
      text: 'new words for @Eve',
      parent,
      media,
      extra: 'kept',
    });
    expect(typeof body.edited).toBe('number');

    const { tree } = await loadTqc1Thread(POST, { fresh: true });
    expect(tree.comments[0].text).toBe('new words for @Eve');
    expect(tree.comments[0].app).toBe('Q-Tube');
  });

  it('publishes nothing when the body cannot be read', async () => {
    const S = await threadKey(POST);
    const identifier = commentIdentifier(S, '0', 'rrrrrrrrrrrr');
    searchRows = [
      {
        name: 'Bob',
        identifier,
        created: 1,
        size: 64,
        metadata: { description: '~tqc1~\nold' },
      },
    ];
    await expect(
      editTqc1CommentText({ myName: 'Bob', identifier, text: 'new' })
    ).rejects.toThrow('could not be read');
    expect(publishes()).toEqual([]);
  });

  it('edits only your own comment', async () => {
    const S = await threadKey(POST);
    const identifier = commentIdentifier(S, '0', 'tttttttttttt');
    searchRows = [
      {
        name: 'Alice',
        identifier,
        created: 1,
        size: 64,
        metadata: { description: '~tqc1~\nhers' },
      },
    ];
    bodies[`Alice|${identifier}`] = { tqc: 1, text: 'hers' };
    await expect(
      editTqc1CommentText({ myName: 'Bob', identifier, text: 'mine now' })
    ).rejects.toThrow('could not be found');
    expect(publishes()).toEqual([]);
  });
});

describe('the thread cache', () => {
  it('keeps no rows from a search that started before the thread changed', async () => {
    const S = await threadKey(POST);
    let answer: (rows: Tqc1Row[]) => void = () => {};
    request.mockImplementationOnce(
      () => new Promise<Tqc1Row[]>((resolve) => (answer = resolve))
    );
    const old = fetchThreadRows(S, { fresh: true });
    // A comment is posted while that search is out.
    invalidateTqc1Thread(S);
    answer([]);
    await expect(old).resolves.toEqual([]);
    expect(peekThreadRows(S)).toBeUndefined();
    // The next search fills the cache as usual.
    await fetchThreadRows(S);
    expect(peekThreadRows(S)).toEqual([]);
  });
});

describe('reading tqc1 bodies', () => {
  it('fetches bodies only where the description says so, base64 or not', async () => {
    const S = await threadKey(POST);
    const long = 'word '.repeat(80).trim();
    const longId = commentIdentifier(S, '0', 'llllllllllll');
    const shortId = commentIdentifier(S, '0', 'ssssssssssss');
    const bareId = commentIdentifier(S, '0', 'bbbbbbbbbbbb');
    searchRows = [
      {
        name: 'Bob',
        identifier: longId,
        created: 1,
        size: 600,
        metadata: { description: buildDescription({ text: long }) },
      },
      {
        name: 'Bob',
        identifier: shortId,
        created: 2,
        size: 64,
        metadata: { description: '~tqc1~\nshort' },
      },
      { name: 'Eve', identifier: bareId, created: 3, size: 64, metadata: null },
    ];
    bodies[`Bob|${longId}`] = utf8ToBase64(
      JSON.stringify({ tqc: 1, text: long })
    );
    bodies[`Eve|${bareId}`] = { tqc: 1, text: 'no metadata yet' };
    const { tree } = await loadTqc1Thread(POST, { fresh: true });
    const found = await fetchMissingBodies(flattenTqc1(tree));
    expect(found.get(`Bob|${longId}`)?.text).toBe(long);
    expect(found.get(`Eve|${bareId}`)?.text).toBe('no metadata yet');
    expect(found.has(`Bob|${shortId}`)).toBe(false);
    const fetched = request.mock.calls.filter(
      ([p]) => p.action === 'FETCH_QDN_RESOURCE'
    );
    expect(fetched).toHaveLength(2);
  });
});

describe('tips on tqc1 comments', () => {
  const SIGNATURE =
    '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';
  const TOKEN = '~tip:5:5HzeBMBKyC4jWPv9~';

  it('publishes a tipped comment with the token and the body field', async () => {
    searchRows = [];
    await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'Thanks for this one!',
      subjectPublisher: 'Alice',
      tip: { signature: SIGNATURE, amount: 5 },
    });
    const [call] = publishes();
    const comment = (call.resources as Record<string, unknown>[])[0];
    expect(String(comment.description).split('\n')[0]).toBe(
      `~tqc1~~a:Torq~~r:${await nameKey('Alice')}~${TOKEN}`
    );
    expect(atob(String(comment.data64))).toBe(
      `{"tqc":1,"text":"Thanks for this one!","tip":{"signature":"${SIGNATURE}","amount":5}}`
    );
    // Its body is remembered: it shows before the node has it.
    const S = await threadKey(POST);
    const { tree } = await loadTqc1Thread(POST);
    const node = tree.comments[0];
    expect(node.identifier.startsWith(`tqc1-${S}-0-`)).toBe(true);
    const found = await fetchMissingBodies([node]);
    expect(found.get(`Bob|${node.identifier}`)).toMatchObject({
      tip: { signature: SIGNATURE, amount: 5 },
    });
    expect(
      request.mock.calls.some(([p]) => p.action === 'FETCH_QDN_RESOURCE')
    ).toBe(false);
  });

  const tippedRow = async (description: string) => {
    const S = await threadKey(POST);
    const identifier = commentIdentifier(S, '0', 'tttttttttttt');
    searchRows = [
      {
        name: 'Bob',
        identifier,
        created: 1000,
        size: 200,
        metadata: { description },
      },
    ];
    bodies[`Bob|${identifier}`] = {
      tqc: 1,
      text: 'Thanks for this one!',
      tip: { signature: SIGNATURE, amount: 5 },
    };
    return identifier;
  };

  it('keeps the token and the field through an edit, and the app it was written in', async () => {
    const identifier = await tippedRow(
      `~tqc1~~a:SubWire~~r:${await nameKey('Alice')}~${TOKEN}\nThanks for this one!`
    );
    await editTqc1CommentText({
      myName: 'Bob',
      identifier,
      text: 'Thanks for this one, really!',
    });
    const [call] = publishes();
    const description = parseDescription(call.description)!;
    expect(String(call.description).split('\n')[0]).toBe(
      `~tqc1~~a:SubWire~~r:${await nameKey('Alice')}~${TOKEN}`
    );
    expect(description.tip).toEqual({
      amountText: '5',
      sigStart: '5HzeBMBKyC4jWPv9',
    });
    const body = JSON.parse(atob(String(call.data64)));
    expect(body.tip).toEqual({ signature: SIGNATURE, amount: 5 });
    expect(body.text).toBe('Thanks for this one, really!');
    expect(Object.keys(body)).toEqual(['tqc', 'text', 'edited', 'tip']);
  });

  it('puts back a token another writer lost, from the body', async () => {
    const identifier = await tippedRow(
      `~tqc1~~a:SubWire~~r:${await nameKey('Alice')}~\nThanks for this one!`
    );
    await editTqc1CommentText({ myName: 'Bob', identifier, text: 'New words' });
    const [call] = publishes();
    expect(String(call.description)).toContain(TOKEN);
    expect(JSON.parse(atob(String(call.data64))).tip).toEqual({
      signature: SIGNATURE,
      amount: 5,
    });
  });

  it('keeps the tip when the same comment is edited twice in a row', async () => {
    const identifier = await tippedRow(
      `~tqc1~~a:SubWire~${TOKEN}\nThanks for this one!`
    );
    await editTqc1CommentText({ myName: 'Bob', identifier, text: 'Once' });
    // The node still serves the first body: the second edit reads the one
    // published here.
    await editTqc1CommentText({ myName: 'Bob', identifier, text: 'Twice' });
    const second = publishes()[1];
    expect(String(second.description)).toContain(TOKEN);
    expect(JSON.parse(atob(String(second.data64)))).toMatchObject({
      text: 'Twice',
      tip: { signature: SIGNATURE, amount: 5 },
    });
  });

  it('passes the tip through editTqc1Comment too', async () => {
    const S = await threadKey(POST);
    await editTqc1Comment({
      subject: POST,
      myName: 'Bob',
      identifier: commentIdentifier(S, '0', 'tttttttttttt'),
      created: 1000,
      text: 'New words',
      tip: { signature: SIGNATURE, amount: 5 },
    });
    const [call] = publishes();
    expect(String(call.description)).toContain(TOKEN);
    expect(JSON.parse(atob(String(call.data64))).tip.signature).toBe(SIGNATURE);
  });

  it('tells a body that is not here from one that is not tqc1', async () => {
    bodies['Bob|tqc1-a'] = { tqc: 1, text: 'here' };
    bodies['Bob|tqc1-b'] = { title: 'not a comment' };
    bodies['Bob|tqc1-c'] = { error: 'Resource not found' };
    expect(await fetchTqc1BodyIfThere('Bob', 'tqc1-a')).toEqual({
      tqc: 1,
      text: 'here',
    });
    expect(await fetchTqc1BodyIfThere('Bob', 'tqc1-b')).toBeNull();
    expect(await fetchTqc1BodyIfThere('Bob', 'tqc1-c')).toBeUndefined();
    expect(await fetchTqc1BodyIfThere('Bob', 'tqc1-missing')).toBeUndefined();
    request.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    expect(await fetchTqc1BodyIfThere('Bob', 'tqc1-a')).toBeUndefined();
  });

  it('shares one request between fetches of the same version', async () => {
    bodies['Bob|tqc1-a'] = { tqc: 1, text: 'here' };
    const [a, b] = await Promise.all([
      fetchTqc1BodyIfThere('Bob', 'tqc1-a', 5),
      fetchTqc1BodyIfThere('Bob', 'tqc1-a', 5),
    ]);
    expect(a).toEqual(b);
    expect(
      request.mock.calls.filter(([p]) => p.action === 'FETCH_QDN_RESOURCE')
    ).toHaveLength(1);
    // Read once, a version is kept.
    await fetchTqc1BodyIfThere('Bob', 'tqc1-a', 5);
    expect(
      request.mock.calls.filter(([p]) => p.action === 'FETCH_QDN_RESOURCE')
    ).toHaveLength(1);
  });

  it('leaves a body that is not here out of fetchMissingBodies, and keeps null for one that is not tqc1', async () => {
    const S = await threadKey(POST);
    const here = commentIdentifier(S, '0', 'hhhhhhhhhhhh');
    const other = commentIdentifier(S, '0', 'oooooooooooo');
    const gone = commentIdentifier(S, '0', 'gggggggggggg');
    const row = (identifier: string, created: number): Tqc1Row => ({
      name: 'Bob',
      identifier,
      created,
      size: 600,
      metadata: { description: `~tqc1~${TOKEN}\nhi` },
    });
    searchRows = [row(here, 1), row(other, 2), row(gone, 3)];
    bodies[`Bob|${here}`] = { tqc: 1, text: 'hi' };
    bodies[`Bob|${other}`] = 'not json at all';
    const { tree } = await loadTqc1Thread(POST, { fresh: true });
    const found = await fetchMissingBodies(flattenTqc1(tree));
    expect(found.get(`Bob|${here}`)).toEqual({ tqc: 1, text: 'hi' });
    expect(found.get(`Bob|${other}`)).toBeNull();
    expect(found.has(`Bob|${gone}`)).toBe(false);
  });
});

describe("the publisher's record body", () => {
  const fetches = () =>
    request.mock.calls.filter(([p]) => p.action === 'FETCH_QDN_RESOURCE');

  async function ownedThread(ownerName = 'Alice') {
    const S = await threadKey(POST);
    const first = commentIdentifier(S, '0', 'aaaaaaaaaaaa');
    const answer = commentIdentifier(S, 'aaaaaaaaaaaa', 'bbbbbbbbbbbb');
    const deeper = commentIdentifier(S, 'bbbbbbbbbbbb', 'cccccccccccc');
    const owner = `tqc1-${S}-owner`;
    searchRows = [
      { name: 'Bob', identifier: first, created: 1, size: 64 },
      { name: 'Carol', identifier: answer, created: 2, size: 64 },
      { name: 'Dave', identifier: deeper, created: 3, size: 64 },
      {
        name: ownerName,
        identifier: owner,
        created: 4,
        size: 400,
        // The lists didn't fit, but the start of them is kept.
        metadata: { description: '~tqc1~~h:aaaaaaaaaaaa~~+~' },
      },
    ].map((row) => ({
      metadata: { description: '~tqc1~\nwords' },
      ...row,
    }));
    return { S, owner };
  }

  it('reads it once and applies it at every level', async () => {
    const { owner } = await ownedThread();
    bodies[`Alice|${owner}`] = utf8ToBase64(
      JSON.stringify({
        tqc: 1,
        hidden: ['cccccccccccc'],
        pinned: ['bbbbbbbbbbbb'],
        locked: true,
      })
    );
    let { tree } = await loadTqc1Thread(POST, { owner: 'alice', fresh: true });
    expect(tree.locked).toBe(true);
    expect(tree.pinned).toEqual(['bbbbbbbbbbbb']);
    const [first] = tree.comments;
    expect(first.hiddenByOwner).toBe(false);
    expect(first.replies[0].replies[0].hiddenByOwner).toBe(true);
    expect(fetches()).toHaveLength(1);

    ({ tree } = await loadTqc1Thread(POST, { owner: 'Alice', fresh: true }));
    expect(tree.locked).toBe(true);
    expect(tree.comments[0].replies[0].replies[0].hiddenByOwner).toBe(true);
    expect(fetches()).toHaveLength(1);
  });

  it("keeps the description's lists when the body can't be read", async () => {
    await ownedThread();
    const { tree } = await loadTqc1Thread(POST, {
      owner: 'Alice',
      fresh: true,
    });
    expect(tree.comments[0].hiddenByOwner).toBe(true);
    expect(tree.locked).toBe(false);
    expect(fetches()).toHaveLength(1);
    // Asked for again next time: it may have arrived.
    await loadTqc1Thread(POST, { owner: 'Alice', fresh: true });
    expect(fetches()).toHaveLength(2);
  });

  it("fetches nothing for someone else's record, or lists that fit", async () => {
    const { owner } = await ownedThread('Mallory');
    bodies[`Mallory|${owner}`] = { tqc: 1, hidden: [], locked: true };
    let { tree } = await loadTqc1Thread(POST, { owner: 'Alice', fresh: true });
    expect(tree.locked).toBe(false);
    expect(tree.comments[0].hiddenByOwner).toBe(false);

    await ownedThread();
    searchRows[3].metadata = { description: '~tqc1~~h:aaaaaaaaaaaa~~lock~' };
    ({ tree } = await loadTqc1Thread(POST, { owner: 'Alice', fresh: true }));
    expect(tree.locked).toBe(true);
    expect(fetches()).toHaveLength(0);
    expect(
      request.mock.calls.filter(([p]) => p.action === 'SEARCH_QDN_RESOURCES')
    ).toHaveLength(2);
  });

  it('goes on without a slow body, and uses it once it comes', async () => {
    const { owner } = await ownedThread();
    let answer: (raw: unknown) => void = () => {};
    bodies[`Alice|${owner}`] = new Promise((resolve) => (answer = resolve));
    vi.useFakeTimers();
    try {
      const loading = loadTqc1Thread(POST, { owner: 'Alice', fresh: true });
      await vi.waitFor(() => expect(fetches()).toHaveLength(1));
      await vi.advanceTimersByTimeAsync(8_000);
      const { tree } = await loading;
      // The description's lists, meanwhile.
      expect(tree.comments[0].hiddenByOwner).toBe(true);
      expect(tree.locked).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    answer({ tqc: 1, hidden: [], pinned: [], locked: true });
    const { tree } = await loadTqc1Thread(POST, {
      owner: 'Alice',
      fresh: true,
    });
    expect(tree.locked).toBe(true);
    expect(tree.comments[0].hiddenByOwner).toBe(false);
    expect(fetches()).toHaveLength(1);
  });
});

describe("Hub's answer to a comment and its subject record", () => {
  /** Hub published all but the resources with these identifiers. */
  const failing = (...identifiers: string[]) => ({
    message: 'Some resources could not be published',
    error: {
      unsuccessfulPublishes: identifiers.map((identifier) => ({
        identifier,
        service: 'COMMENT',
        name: 'BOB',
        reason: 'Failed',
      })),
    },
  });

  const subjectRow = (name: string, subject = POST): Tqc1Row => {
    const record = buildSubjectRecord(subject, 'x');
    return {
      name,
      identifier: `tqc1-${S0}-subject`,
      service: 'COMMENT',
      size: 80,
      created: Date.now(),
      metadata: { description: record.description },
    };
  };
  let S0 = '';

  beforeEach(async () => {
    S0 = await threadKey(POST);
  });

  it('keeps a comment whose subject record failed, and owes the record', async () => {
    publishAnswers = [failing(`tqc1-${S0}-subject`)];
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'First!',
      subjectPublisher: 'Alice',
    });
    const { tree, rows } = await loadTqc1Thread(POST, { fresh: true });
    expect(tree.comments.map((c) => c.text)).toEqual(['First!']);
    // The failed row isn't shown as sent.
    expect(rows.map((row) => row.identifier)).toEqual([published.identifier]);
    expect(await listsSubjectRecord(S0, rows)).toBe(false);
    expect(owedTqc1SubjectRecord(S0)).toMatchObject({
      name: 'Bob',
      subject: POST,
      C: published.C,
    });
    // Kept across a reload.
    resetTqc1Cache({ keepStorage: true });
    expect(owedTqc1SubjectRecord(S0)?.C).toBe(published.C);
  });

  it('fails only when the comment itself failed', async () => {
    publishAnswers = [
      {
        error: {
          unsuccessfulPublishes: [
            { identifier: 'placeholder', reason: 'Failed' },
          ],
        },
      },
    ];
    // Failures that match nothing sent: the whole request failed.
    await expect(
      publishTqc1Comment({ subject: POST, myName: 'Bob', text: 'Hi' })
    ).rejects.toBeTruthy();
    expect(owedTqc1SubjectRecord(S0)).toBeNull();
    expect((await loadTqc1Thread(POST, { fresh: true })).tree.comments).toEqual(
      []
    );
  });

  it('matches failures by service, name and identifier, or by identifier alone', async () => {
    const resources = [
      { service: 'COMMENT', name: 'Bob', identifier: 'tqc1-a' },
      { service: 'COMMENT', name: 'Bob', identifier: 'tqc1-b' },
    ];
    publishAnswers = [
      {
        error: {
          unsuccessfulPublishes: [
            { identifier: 'tqc1-a', service: 'COMMENT', name: 'bob' },
          ],
        },
      },
      { error: { unsuccessfulPublishes: [{ identifier: 'tqc1-b' }] } },
      {
        error: {
          unsuccessfulPublishes: [
            { identifier: 'tqc1-a', service: 'COMMENT', name: 'Alice' },
          ],
        },
      },
      { error: 'Something went wrong' },
    ];
    expect((await sendResourcesReportingFailures(resources)).failed).toEqual([
      resources[0],
    ]);
    expect((await sendResourcesReportingFailures(resources)).failed).toEqual([
      resources[1],
    ]);
    await expect(
      sendResourcesReportingFailures(resources)
    ).rejects.toBeTruthy();
    await expect(
      sendResourcesReportingFailures(resources)
    ).rejects.toBeTruthy();
  });

  it('finishes with the subject record alone, after a fresh search finds none', async () => {
    publishAnswers = [failing(`tqc1-${S0}-subject`)];
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'First!',
    });
    request.mockClear();
    // Another name can't finish it.
    expect(await publishOwedTqc1SubjectRecord(S0, 'Alice')).toBeNull();

    expect(await publishOwedTqc1SubjectRecord(S0, 'Bob')).toBe('published');
    // One fresh search, then the record alone.
    expect(
      request.mock.calls.filter(([p]) => p.action === 'SEARCH_QDN_RESOURCES')
    ).toHaveLength(1);
    expect(publishes()).toEqual([
      expect.objectContaining({
        action: 'PUBLISH_QDN_RESOURCE',
        service: 'COMMENT',
        name: 'Bob',
        identifier: `tqc1-${S0}-subject`,
      }),
    ]);
    expect(owedTqc1SubjectRecord(S0)).toBeNull();
    // Hub published it here: it counts before search lists it.
    const { rows } = await loadTqc1Thread(POST, { fresh: true });
    expect(await listsSubjectRecord(S0, rows)).toBe(true);
    expect(rows.map((row) => row.identifier)).toContain(published.identifier);
  });

  it("ends the owed record when any name's valid record is listed", async () => {
    publishAnswers = [failing(`tqc1-${S0}-subject`)];
    await publishTqc1Comment({ subject: POST, myName: 'Bob', text: 'Hi' });
    searchRows = [subjectRow('Alice')];
    const rows = await fetchThreadRows(S0, { fresh: true });
    expect(await settleOwedTqc1SubjectRecord(S0, rows)).toBe('listed');
    expect(owedTqc1SubjectRecord(S0)).toBeNull();
  });

  it('keeps it when the listed record names another subject', async () => {
    publishAnswers = [failing(`tqc1-${S0}-subject`)];
    await publishTqc1Comment({ subject: POST, myName: 'Bob', text: 'Hi' });
    const other = tqc1Subjects.qdn(
      'DOCUMENT',
      'Alice',
      'ZZZZRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-AbCdEfGhIjKlMnO-v1'
    );
    searchRows = [subjectRow('Alice', other)];
    const rows = await fetchThreadRows(S0, { fresh: true });
    expect(await settleOwedTqc1SubjectRecord(S0, rows)).toBeNull();
    expect(owedTqc1SubjectRecord(S0)).not.toBeNull();
    // Finish still sends one.
    expect(await publishOwedTqc1SubjectRecord(S0, 'Bob')).toBe('published');
  });

  it('ends the owed record once the comment is deleted', async () => {
    publishAnswers = [failing(`tqc1-${S0}-subject`)];
    const published = await publishTqc1Comment({
      subject: POST,
      myName: 'Bob',
      text: 'Hi',
    });
    await deleteTqc1Comment({
      subject: POST,
      myName: 'Bob',
      identifier: published.identifier,
      created: published.row.created ?? Date.now(),
    });
    expect(owedTqc1SubjectRecord(S0)).toBeNull();
  });

  it('ends it after a day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(1_765_000_000_000);
      publishAnswers = [failing(`tqc1-${S0}-subject`)];
      await publishTqc1Comment({ subject: POST, myName: 'Bob', text: 'Hi' });
      expect(owedTqc1SubjectRecord(S0)).not.toBeNull();
      vi.setSystemTime(1_765_000_000_000 + 24 * 60 * 60_000);
      expect(owedTqc1SubjectRecord(S0)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('pending rows and the subject record check', () => {
  let S0 = '';
  const record = () => {
    const built = buildSubjectRecord(POST, S0);
    return {
      name: 'Bob',
      identifier: built.identifier,
      service: 'COMMENT',
      size: 80,
      created: Date.now(),
      metadata: { description: built.description },
    } as Tqc1Row;
  };

  beforeEach(async () => {
    S0 = await threadKey(POST);
  });

  it("doesn't count a subject record this page is still sending", async () => {
    addTqc1Pending(S0, [record()], 'sending');
    let rows = await fetchThreadRows(S0, { fresh: true });
    expect(rows).toHaveLength(1);
    expect(await listsSubjectRecord(S0, rows)).toBe(false);
    markTqc1Pending(S0, record().identifier, 'syncing');
    rows = await fetchThreadRows(S0, { fresh: true });
    expect(await listsSubjectRecord(S0, rows)).toBe(true);
  });

  it('counts one a reload brought back before Hub answered only once search lists it', async () => {
    addTqc1Pending(S0, [record()], 'sending');
    resetTqc1Cache({ keepStorage: true });
    let rows = await fetchThreadRows(S0, { fresh: true });
    // Shown as before the reload, not counted.
    expect(rows.map((row) => row.identifier)).toEqual([record().identifier]);
    expect(await listsSubjectRecord(S0, rows)).toBe(false);
    searchRows = [record()];
    rows = await fetchThreadRows(S0, { fresh: true });
    expect(await listsSubjectRecord(S0, rows)).toBe(true);
  });

  it('counts one saved as published at once after a reload', async () => {
    addTqc1Pending(S0, [record()], 'syncing');
    resetTqc1Cache({ keepStorage: true });
    const rows = await fetchThreadRows(S0, { fresh: true });
    expect(await listsSubjectRecord(S0, rows)).toBe(true);
  });

  it('lets a listed row decide over a pending copy of it', async () => {
    // Search lists a valid record; an edit to it, with other text, is on
    // its way.
    searchRows = [{ ...record(), created: 1 }];
    const broken = {
      ...record(),
      created: 1,
      updated: Date.now(),
      metadata: { description: '~tqc1~~s~\nsomething else' },
    };
    addTqc1Pending(S0, [broken], 'sending');
    const rows = await fetchThreadRows(S0, { fresh: true });
    expect(rows[0].metadata?.description).toBe(broken.metadata.description);
    expect(await listsSubjectRecord(S0, rows)).toBe(true);
  });

  it('gives the same resources for the same input', async () => {
    const input = {
      subject: POST,
      myName: 'Bob',
      text: 'Same words',
      subjectPublisher: 'Alice',
      C: 'abcdefabcdef',
      hasSubjectRecord: false,
    };
    const first = await prepareTqc1Comment(input);
    const second = await prepareTqc1Comment(input);
    expect(second.resources).toEqual(first.resources);
    expect(first.resources.map((r) => r.identifier)).toEqual([
      commentIdentifier(S0, '0', 'abcdefabcdef'),
      `tqc1-${S0}-subject`,
    ]);
    // Nothing is sent by preparing.
    expect(publishes()).toEqual([]);
  });
});
