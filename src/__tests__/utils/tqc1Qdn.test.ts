import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDescription,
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
  flattenTqc1,
  invalidateTqc1Thread,
  loadTqc1Thread,
  peekThreadRows,
  publishTqc1Comment,
  resetTqc1Cache,
  utf8ToBase64,
} from '../../utils/tqc1Qdn';

const POST = tqc1Subjects.qdn(
  'DOCUMENT',
  'Alice',
  'MhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-AbCdEfGhIjKlMnO-v1'
);

let searchRows: Tqc1Row[] = [];
let bodies: Record<string, unknown> = {};
const request = vi.fn(async (params: Record<string, unknown>) => {
  if (params.action === 'SEARCH_QDN_RESOURCES') return searchRows;
  if (params.action === 'FETCH_QDN_RESOURCE') {
    return bodies[`${params.name}|${params.identifier}`];
  }
  return true;
});

beforeEach(() => {
  resetTqc1Cache();
  searchRows = [];
  bodies = {};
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
