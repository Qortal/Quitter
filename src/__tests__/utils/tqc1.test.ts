import { describe, expect, it } from 'vitest';
import {
  applyOwner,
  appToken,
  bodyGoesOnChain,
  buildBody,
  buildDescription,
  buildSubjectRecord,
  buildTree,
  commentIdentifier,
  deletedDescription,
  foreignParentKey,
  nameKey,
  newCommentId,
  normalizeSubject,
  parseBody,
  parseCommentIdentifier,
  parseDescription,
  parseOwnerBody,
  pickKeywords,
  bodyTipField,
  parseTipToken,
  qortUnits,
  readBodyTip,
  subjectFromRecordBody,
  subjectFromRows,
  subjectPublisher,
  textGoesOnChain,
  threadKey,
  tipAmountText,
  tipsAgree,
  tipToken,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';

const bytes = (text: string) => new TextEncoder().encode(text).length;
const VIDEO = tqc1Subjects.qdn(
  'DOCUMENT',
  'Simon James',
  'qtube_vid_example_abc123_metadata'
);

describe('tqc1 keys (the standard test vectors)', () => {
  it('builds subjects the way Hub builds its review keys', () => {
    expect(VIDEO).toBe(
      'DOCUMENT:simon james\nqtube_vid_example_abc123_metadata'
    );
    expect(tqc1Subjects.qdn('APP', 'Torq', 'default')).toBe('APP:torq');
    expect(tqc1Subjects.qdn('app', ' Torq ')).toBe('APP:torq');
    expect(tqc1Subjects.name('Simon James')).toBe('name:simon james');
  });

  it('puts subjects from templates in the standard form', () => {
    expect(normalizeSubject('name: Bob ')).toBe('name:bob');
    expect(normalizeSubject('app:Q-Mintership:QAddr')).toBe(
      'app:q-mintership:QAddr'
    );
    expect(normalizeSubject('document:Simon James\nqtube_vid_x_metadata')).toBe(
      'DOCUMENT:simon james\nqtube_vid_x_metadata'
    );
    expect(normalizeSubject('APP:Torq\ndefault')).toBe('APP:torq');
    expect(normalizeSubject('tx:3tQ7')).toBe('tx:3tQ7');
    expect(normalizeSubject('block:')).toBeNull();
    expect(normalizeSubject('nonsense')).toBeNull();
  });

  it('matches the published thread keys', async () => {
    expect(await threadKey(VIDEO)).toBe('b23a0cdd0c20a7ae');
    expect(
      await threadKey(
        'DOCUMENT:simon james\nMhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-AbCdEfGhIjKlMnO-v1'
      )
    ).toBe('863a17ae1dd14cac');
    expect(await threadKey('APP:torq')).toBe('c15fec2b66a28b75');
    expect(await threadKey('tx:3tQ7exampleSignatureBase58')).toBe(
      '2944ae96c8ab58bd'
    );
    expect(await threadKey('address:QhKg9DUiJViD1Z5aVb9tzmatVvezUTa7pu')).toBe(
      '965e5c417a19d543'
    );
    expect(await threadKey('name:simon james')).toBe('7be3b17dbd787f4c');
  });

  it('matches the published name keys and older-comment key', async () => {
    expect(await nameKey('Simon James')).toBe('435d51c8fc0d6319');
    expect(await nameKey(' simon james')).toBe('435d51c8fc0d6319');
    expect(await nameKey('Bob')).toBe('81b637d8fcd2c6da');
    expect(await nameKey('Alice')).toBe('2bd806c97f0e00af');
    expect(
      await foreignParentKey(
        'DOCUMENT',
        'Simon James',
        'MhNiRYdzkaP9dz-Tj2WBN-AAAAAAAAAAAAAA-BBBBBBBBBBBBBBB-v1'
      )
    ).toBe('4d0cbd60e43a');
  });
});

describe('tqc1 identifiers', () => {
  it('makes 12-character ids from a-z0-9', () => {
    const ids = new Set(Array.from({ length: 50 }, newCommentId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]{12}$/);
  });

  it('parses comment identifiers exactly', () => {
    const S = 'b23a0cdd0c20a7ae';
    const top = commentIdentifier(S, '0', 'k3v9q2x7m1pa');
    expect(top).toBe('tqc1-b23a0cdd0c20a7ae-0-k3v9q2x7m1pa');
    expect(parseCommentIdentifier(top)).toEqual({
      S,
      P: '0',
      C: 'k3v9q2x7m1pa',
    });
    expect(
      parseCommentIdentifier(
        commentIdentifier(S, 'k3v9q2x7m1pa', 'z8w2e4r6t0yu')
      )
    ).toEqual({ S, P: 'k3v9q2x7m1pa', C: 'z8w2e4r6t0yu' });
    expect(parseCommentIdentifier(top.toUpperCase())).toBeNull();
    expect(parseCommentIdentifier(`tqc1-${S}-owner`)).toBeNull();
    expect(parseCommentIdentifier(`tqc1-${S}-subject`)).toBeNull();
  });
});

describe('tqc1 descriptions', () => {
  it('keeps a short text whole (the standard example)', async () => {
    const description = buildDescription({
      answersKey: await nameKey('Simon James'),
      text: 'Great video!\nThe part at 3:10 is my favourite.',
    });
    expect(description).toBe(
      '~tqc1~~r:435d51c8fc0d6319~\nGreat video!\nThe part at 3:10 is my favourite.'
    );
    expect(bytes(description)).toBe(73);
    const parsed = parseDescription(description)!;
    expect(parsed.answers).toBe('435d51c8fc0d6319');
    expect(parsed.more).toBe(false);
    expect(parsed.text).toBe('Great video!\nThe part at 3:10 is my favourite.');
  });

  it('keeps the start of a long text and adds keywords from the rest', async () => {
    const text =
      'Steps to create an entity relationship diagram: first identify the entities, the things your system keeps track of, like customers, orders and products. Then list the attributes of each entity and mark the key. Next, define the relationships connecting them and their cardinality: one customer places many orders. Finally draw it with lines and check it with the people who will use the database.';
    const description = buildDescription({
      answersKey: await nameKey('Bob'),
      text,
    });
    expect(bytes(description)).toBeLessThanOrEqual(240);
    const parsed = parseDescription(description)!;
    expect(parsed.more).toBe(true);
    expect(parsed.keywords).toContain('cardinality');
    expect(parsed.keywords).toContain('relationships');
    expect(parsed.text.startsWith('Steps to create an entity')).toBe(true);
    // The start is not cut inside a word.
    expect(text.startsWith(parsed.text)).toBe(true);
    expect(text[parsed.text.length]).toMatch(/\s/);
  });

  it('never goes over 240 bytes, whatever the tokens and alphabet', () => {
    const text = 'Привет мир, это длинный текст. '.repeat(20);
    const description = buildDescription({
      answersKey: 'a'.repeat(16),
      mentionKeys: ['b'.repeat(16), 'c'.repeat(16), 'd'.repeat(16)],
      tags: ['#qortal', 'Torq', 'x~y'],
      hasMedia: true,
      text,
    });
    expect(bytes(description)).toBeLessThanOrEqual(240);
    const parsed = parseDescription(description)!;
    expect(parsed.mentions).toHaveLength(3);
    expect(parsed.tags).toEqual(['qortal', 'torq', 'xy']);
    expect(parsed.hasMedia).toBe(true);
    expect(parsed.more).toBe(true);
  });

  it('names the app a comment was written in, for its label', () => {
    const description = buildDescription({
      app: 'Torq',
      answersKey: '435d51c8fc0d6319',
      text: 'Great video!',
    });
    expect(description).toBe(
      '~tqc1~~a:Torq~~r:435d51c8fc0d6319~\nGreat video!'
    );
    const parsed = parseDescription(description)!;
    expect(parsed.app).toBe('Torq');
    expect(parsed.answers).toBe('435d51c8fc0d6319');
    expect(parsed.text).toBe('Great video!');
    // Unsaid: no label.
    expect(parseDescription('~tqc1~\nHi')!.app).toBeNull();
    expect(
      parseDescription(buildDescription({ app: 'Q-Tube', text: 'x' }))!.app
    ).toBe('Q-Tube');
  });

  it('keeps an app name short and free of token marks', () => {
    expect(appToken('  Q-Tube ')).toBe('Q-Tube');
    expect(appToken('Bad~App\nName')).toBe('Bad App Name');
    expect(appToken('')).toBeNull();
    expect(appToken('x'.repeat(25))).toBeNull();
    expect(buildDescription({ app: 'x'.repeat(25), text: 'hi' })).toBe(
      '~tqc1~\nhi'
    );
  });

  it('reads tokens from the first line only', () => {
    const parsed = parseDescription('~tqc1~\nhello ~x~ world')!;
    expect(parsed.deleted).toBe(false);
    expect(parsed.text).toBe('hello ~x~ world');
    expect(parseDescription('~#tag~,~rply~')).toBeNull();
    expect(parseDescription(deletedDescription())!.deleted).toBe(true);
  });
});

describe('tqc1 keywords', () => {
  it('skips words search can already see, and words inside other words', () => {
    const keywords = pickKeywords(
      'Mintership mint minting nodes nodes',
      'all about nodes',
      100
    ).split(' ');
    expect(keywords).toContain('mintership');
    expect(keywords).toContain('minting');
    expect(keywords).not.toContain('mint');
    expect(keywords).not.toContain('nodes');
  });

  it('puts frequent words first and stays within the budget', () => {
    expect(pickKeywords('zebra apple apple banana', '', 100)).toBe(
      'apple banana zebra'
    );
    expect(pickKeywords('alphabet bravo charlie', '', 7)).toBe('charlie');
    expect(pickKeywords('words', '', 0)).toBe('');
  });
});

describe('tqc1 bodies', () => {
  it('builds the small body of the standard example', () => {
    const body = buildBody({
      text: 'Great video!\nThe part at 3:10 is my favourite.',
    });
    expect(body).toBe(
      '{"tqc":1,"text":"Great video!\\nThe part at 3:10 is my favourite."}'
    );
    expect(bytes(body)).toBe(66);
    expect(bodyGoesOnChain(body)).toBe(true);
    expect(parseBody(body)?.text).toBe(
      'Great video!\nThe part at 3:10 is my favourite.'
    );
  });

  it('knows when a text still fits on the chain', () => {
    expect(textGoesOnChain('a'.repeat(220))).toBe(true);
    expect(textGoesOnChain('a'.repeat(221))).toBe(false);
    // Two bytes a character.
    expect(textGoesOnChain('é'.repeat(110))).toBe(true);
    expect(textGoesOnChain('é'.repeat(111))).toBe(false);
  });

  it('rejects bodies of other formats', () => {
    expect(parseBody('{"text":"hi","timestamp":1}')).toBeNull();
    expect(parseBody('not json')).toBeNull();
  });
});

describe('tqc1 subject records', () => {
  it('builds and checks the record of the example video', async () => {
    const S = await threadKey(VIDEO);
    const record = buildSubjectRecord(VIDEO, S);
    expect(record.identifier).toBe('tqc1-b23a0cdd0c20a7ae-subject');
    expect(record.description).toBe(`~tqc1~~s~\n${VIDEO}`);
    expect(bytes(record.description)).toBe(64);
    expect(bytes(record.body)).toBe(77);
    const rows: Tqc1Row[] = [
      {
        name: 'Mallory',
        identifier: record.identifier,
        metadata: { description: '~tqc1~~s~\nDOCUMENT:mallory\nfake' },
      },
      {
        name: 'Bob',
        identifier: record.identifier,
        metadata: { description: record.description },
      },
    ];
    expect(await subjectFromRows(rows, S)).toBe(VIDEO);
    expect(await subjectFromRecordBody(record.body, S)).toBe(VIDEO);
    expect(
      await subjectFromRecordBody('{"tqc":1,"subject":"x"}', S)
    ).toBeNull();
  });
});

describe('tqc1 threads', () => {
  const S = 'b23a0cdd0c20a7ae';
  const row = (
    name: string,
    P: string,
    C: string,
    created: number,
    description?: string,
    size = 120
  ): Tqc1Row => ({
    name,
    identifier: commentIdentifier(S, P, C),
    created,
    size,
    metadata: description === undefined ? null : { description },
  });

  it('builds the tree from one search', () => {
    const tree = buildTree(
      [
        row('Bob', 'k3v9q2x7m1pa', 'z8w2e4r6t0yu', 20, '~tqc1~\nan answer'),
        row('Alice', '0', 'k3v9q2x7m1pa', 10, '~tqc1~\nfirst'),
        row('Eve', '0', 'eeeeeeeeeeee', 30, deletedDescription(), 32),
        row('Carol', '0', 'cccccccccccc', 40, undefined, 900),
        {
          name: 'Bob',
          identifier: `tqc1-${S}-subject`,
          created: 10,
          size: 96,
          metadata: { description: `~tqc1~~s~\n${VIDEO}` },
        },
        // Searches ignore case; such rows are not part of the thread.
        {
          name: 'Zed',
          identifier: commentIdentifier(S, '0', 'k3v9q2x7m1pa').toUpperCase(),
          created: 5,
        },
      ],
      S
    );
    expect(tree.hasSubjectRecord).toBe(true);
    expect(tree.count).toBe(3);
    expect(tree.comments.map((c) => c.name)).toEqual(['Alice', 'Eve', 'Carol']);
    expect(tree.comments[0].replies.map((c) => c.text)).toEqual(['an answer']);
    expect(tree.comments[0].onChain).toBe(true);
    expect(tree.comments[1].deleted).toBe(true);
    // No metadata on this node yet: the body has to be read.
    expect(tree.comments[2].needsBody).toBe(true);
    expect(tree.comments[2].onChain).toBe(false);
  });

  it('keeps the app each comment says it was written in', () => {
    const tree = buildTree(
      [
        row('Alice', '0', 'aaaaaaaaaaaa', 10, '~tqc1~~a:Q-Tube~\nfrom Q-Tube'),
        row('Bob', '0', 'bbbbbbbbbbbb', 20, '~tqc1~\nunsaid'),
      ],
      S
    );
    expect(tree.comments.map((c) => c.app)).toEqual(['Q-Tube', null]);
    expect(tree.comments[0].text).toBe('from Q-Tube');
  });

  it('lets the older of two comments keep a shared id, and lifts orphans', () => {
    const tree = buildTree(
      [
        row('Alice', '0', 'aaaaaaaaaaaa', 10, '~tqc1~\nfirst'),
        row('Mallory', '0', 'aaaaaaaaaaaa', 20, '~tqc1~\ncopy'),
        row('Bob', 'aaaaaaaaaaaa', 'bbbbbbbbbbbb', 30, '~tqc1~\nanswer'),
        row('Carol', 'gonegonegone', 'cccccccccccc', 40, '~tqc1~\norphan'),
      ],
      S
    );
    expect(tree.byC.get('aaaaaaaaaaaa')?.name).toBe('Alice');
    expect(tree.comments[0].replies.map((c) => c.name)).toEqual(['Bob']);
    expect(tree.comments.map((c) => c.name)).toEqual([
      'Alice',
      'Mallory',
      'Carol',
    ]);
  });

  it('files answers to older-format comments under their key', () => {
    const tree = buildTree(
      [row('Bob', '4d0cbd60e43a', 'bbbbbbbbbbbb', 30, '~tqc1~\nanswer')],
      S,
      { foreignParents: new Set(['4d0cbd60e43a']) }
    );
    expect(tree.comments).toHaveLength(0);
    expect(tree.foreignAnswers.get('4d0cbd60e43a')?.[0].name).toBe('Bob');
  });

  it("applies only the subject publisher's record", () => {
    const rows = [
      row('Alice', '0', 'aaaaaaaaaaaa', 10, '~tqc1~\nfirst'),
      {
        name: 'Mallory',
        identifier: `tqc1-${S}-owner`,
        created: 11,
        metadata: { description: '~tqc1~~h:aaaaaaaaaaaa~~lock~' },
      },
    ];
    expect(buildTree(rows, S, { owner: 'Simon James' }).locked).toBe(false);
    const owned = buildTree(
      [
        ...rows,
        {
          name: 'Simon James',
          identifier: `tqc1-${S}-owner`,
          created: 12,
          metadata: { description: '~tqc1~~h:aaaaaaaaaaaa~~lock~' },
        },
      ],
      S,
      { owner: 'simon james' }
    );
    expect(owned.locked).toBe(true);
    expect(owned.comments[0].hiddenByOwner).toBe(true);
  });

  it("reads the publisher's record body", () => {
    const body = {
      tqc: 1,
      hidden: ['aaaaaaaaaaaa', 7, null],
      pinned: ['bbbbbbbbbbbb'],
      locked: true,
    };
    expect(parseOwnerBody(JSON.stringify(body))).toEqual({
      hidden: ['aaaaaaaaaaaa'],
      pinned: ['bbbbbbbbbbbb'],
      locked: true,
    });
    // Only `true` closes the thread; missing lists are empty.
    expect(parseOwnerBody({ tqc: 1, locked: 'yes' })).toEqual({
      hidden: [],
      pinned: [],
      locked: false,
    });
    expect(parseOwnerBody({ tqc: 2, hidden: ['aaaaaaaaaaaa'] })).toBeNull();
    expect(parseOwnerBody('not json')).toBeNull();
    expect(parseOwnerBody(null)).toBeNull();
  });

  it("applies the publisher's record body when the lists don't fit", () => {
    const owner = (description: string | null, size = 400): Tqc1Row => ({
      name: 'Simon James',
      identifier: `tqc1-${S}-owner`,
      created: 50,
      size,
      metadata: description === null ? null : { description },
    });
    const comments = [
      row('Alice', '0', 'aaaaaaaaaaaa', 10, '~tqc1~\nfirst'),
      row('Bob', 'aaaaaaaaaaaa', 'bbbbbbbbbbbb', 20, '~tqc1~\nan answer'),
      row('Carol', 'bbbbbbbbbbbb', 'cccccccccccc', 30, '~tqc1~\ndeeper'),
      row('Dave', '0', 'dddddddddddd', 40, '~tqc1~\nlast'),
    ];
    const record = owner('~tqc1~~+~');
    const tree = buildTree([...comments, record], S, {
      owner: 'simon james',
    });
    expect(tree.ownerRowNeedingBody).toBe(record);
    expect(tree.locked).toBe(false);

    const owned = applyOwner(tree, {
      hidden: ['cccccccccccc'],
      pinned: ['dddddddddddd'],
      locked: true,
    });
    const deeper = owned.comments[0].replies[0].replies[0];
    expect(deeper.name).toBe('Carol');
    expect(deeper.hiddenByOwner).toBe(true);
    expect(owned.comments[0].hiddenByOwner).toBe(false);
    expect(owned.comments[0].replies[0].hiddenByOwner).toBe(false);
    expect(owned.pinned).toEqual(['dddddddddddd']);
    expect(owned.locked).toBe(true);
    expect(owned.foreignAnswers).toBe(tree.foreignAnswers);

    // A record whose description hasn't arrived is read from its body too.
    const bare = owner(null);
    expect(
      buildTree([...comments, bare], S, { owner: 'Simon James' })
        .ownerRowNeedingBody
    ).toBe(bare);
    // Lists that fit, and a deleted record, need no body.
    expect(
      buildTree([...comments, owner('~tqc1~~h:aaaaaaaaaaaa~')], S, {
        owner: 'Simon James',
      }).ownerRowNeedingBody
    ).toBeNull();
    expect(
      buildTree([...comments, owner(null, 32)], S, { owner: 'Simon James' })
        .ownerRowNeedingBody
    ).toBeNull();
  });

  it("ignores a record body that isn't the publisher's", () => {
    const tree = buildTree(
      [
        row('Alice', '0', 'aaaaaaaaaaaa', 10, '~tqc1~\nfirst'),
        {
          name: 'Mallory',
          identifier: `tqc1-${S}-owner`,
          created: 11,
          size: 400,
          metadata: { description: '~tqc1~~+~' },
        },
      ],
      S,
      { owner: 'Simon James' }
    );
    expect(tree.ownerRowNeedingBody).toBeNull();
    expect(tree.comments[0].hiddenByOwner).toBe(false);
  });

  it('hides answers to older-format comments too', () => {
    const tree = buildTree(
      [row('Bob', '4d0cbd60e43a', 'bbbbbbbbbbbb', 30, '~tqc1~\nanswer')],
      S,
      { foreignParents: new Set(['4d0cbd60e43a']) }
    );
    const owned = applyOwner(tree, {
      hidden: ['bbbbbbbbbbbb'],
      pinned: [],
      locked: false,
    });
    expect(owned.foreignAnswers.get('4d0cbd60e43a')?.[0].hiddenByOwner).toBe(
      true
    );
  });
});

describe('tqc1 tips (the standard, section 18)', () => {
  const SIGNATURE =
    '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';
  const ARTICLE = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-AbCdEfGhIjKlMnO-v1';

  it('writes amounts as plain decimals, without an exponent or trailing zeros', () => {
    expect(tipAmountText(5)).toBe('5');
    expect(tipAmountText(0.5)).toBe('0.5');
    expect(tipAmountText(12.25)).toBe('12.25');
    expect(tipAmountText(1.12345678)).toBe('1.12345678');
    expect(tipAmountText(0.00000001)).toBe('0.00000001');
    expect(tipAmountText(1e-7)).toBe('0.0000001');
    // Far beyond any balance toFixed turns to an exponent: no token then.
    expect(
      tipToken({ amountText: tipAmountText(1e21), signature: 'x'.repeat(16) })
    ).toBeNull();
    expect(tipAmountText(10)).toBe('10');
  });

  it('builds and reads the token', () => {
    for (const amount of [5, 0.5, 12.25, 1.12345678]) {
      const token = tipToken({
        amountText: tipAmountText(amount),
        signature: SIGNATURE,
      })!;
      expect(token).toBe(`~tip:${tipAmountText(amount)}:5HzeBMBKyC4jWPv9~`);
      expect(parseTipToken(token)).toEqual({
        amountText: tipAmountText(amount),
        sigStart: '5HzeBMBKyC4jWPv9',
      });
    }
    // No amount, a zero, too many decimals, a short or non-base58 start.
    expect(tipToken({ amountText: '0', signature: SIGNATURE })).toBeNull();
    expect(parseTipToken('~tip:1.123456789:5HzeBMBKyC4jWPv9~')).toBeNull();
    expect(parseTipToken('~tip:5:5HzeBMBKyC4jWPv~')).toBeNull();
    expect(parseTipToken('~tip:5:0HzeBMBKyC4jWPv9~')).toBeNull();
    expect(parseTipToken('~tip:1e3:5HzeBMBKyC4jWPv9~')).toBeNull();
  });

  it('puts the token after the tags and before ~m~, ~+~ and ~k:', () => {
    const tip = { amountText: '5', signature: SIGNATURE };
    const withMedia = buildDescription({
      app: 'SubWire',
      answersKey: '435d51c8fc0d6319',
      mentionKeys: ['aaaaaaaaaaaaaaaa'],
      tags: ['qortal'],
      hasMedia: true,
      tip,
      text: 'hi',
    });
    expect(withMedia.split('\n')[0]).toBe(
      '~tqc1~~a:SubWire~~r:435d51c8fc0d6319~~@:aaaaaaaaaaaaaaaa~~t:qortal~~tip:5:5HzeBMBKyC4jWPv9~~m~'
    );
    const long = buildDescription({
      tip,
      text: `${'Thanks for writing this, it helped. '.repeat(6)}Later words: validators, minting, sponsorship, rewards.`,
    });
    const head = long.split('\n')[0];
    expect(head.startsWith('~tqc1~~tip:5:5HzeBMBKyC4jWPv9~~+~')).toBe(true);
    expect(head).toContain('~k:');
    expect(bytes(long)).toBeLessThanOrEqual(240);
    expect(parseDescription(long)?.tip).toEqual({
      amountText: '5',
      sigStart: '5HzeBMBKyC4jWPv9',
    });
  });

  it('leaves hashtags and every other field as they were', () => {
    const plain = buildDescription({
      app: 'Torq',
      answersKey: '435d51c8fc0d6319',
      tags: ['tips', 'tipjar'],
      text: 'Thanks #tips',
    });
    const tipped = buildDescription({
      app: 'Torq',
      answersKey: '435d51c8fc0d6319',
      tags: ['tips', 'tipjar'],
      tip: { amountText: '0.5', signature: SIGNATURE },
      text: 'Thanks #tips',
    });
    const a = parseDescription(plain)!;
    const b = parseDescription(tipped)!;
    expect(b.tags).toEqual(['tips', 'tipjar']);
    expect({ ...b, tip: null }).toEqual(a);
    expect(a.tip).toBeNull();
    expect(b.tip).toEqual({ amountText: '0.5', sigStart: '5HzeBMBKyC4jWPv9' });
    // The first token that parses is the one read.
    expect(
      parseDescription(
        '~tqc1~~tip:0:5HzeBMBKyC4jWPv9~~tip:2:5HzeBMBKyC4jWPv9~\nhi'
      )?.tip
    ).toEqual({ amountText: '2', sigStart: '5HzeBMBKyC4jWPv9' });
  });

  it('reads only a whole body field, and checks it against the token', () => {
    expect(readBodyTip({ tip: { signature: SIGNATURE, amount: 5 } })).toEqual({
      signature: SIGNATURE,
      amount: 5,
    });
    expect(readBodyTip({ tip: { signature: 'short', amount: 5 } })).toBeNull();
    expect(
      readBodyTip({ tip: { signature: SIGNATURE, amount: 0 } })
    ).toBeNull();
    expect(
      readBodyTip({ tip: { signature: SIGNATURE, amount: '5' } })
    ).toBeNull();
    expect(readBodyTip({ text: 'no tip' })).toBeNull();
    expect(readBodyTip(null)).toBeNull();
    const token = { amountText: '1.12345678', sigStart: '5HzeBMBKyC4jWPv9' };
    expect(tipsAgree(token, { signature: SIGNATURE, amount: 1.12345678 })).toBe(
      true
    );
    // The 8th decimal differs.
    expect(tipsAgree(token, { signature: SIGNATURE, amount: 1.12345679 })).toBe(
      false
    );
    expect(
      tipsAgree(
        { ...token, sigStart: '5HzeBMBKyC4jWPvX' },
        {
          signature: SIGNATURE,
          amount: 1.12345678,
        }
      )
    ).toBe(false);
    expect(qortUnits('0.1') + qortUnits(0.2)).toBe(qortUnits(0.3));
  });

  it("asks for the body of a tipped comment, and drops a deleted one's tip", async () => {
    const S = await threadKey(VIDEO);
    const description = buildDescription({
      tip: { amountText: '5', signature: SIGNATURE },
      text: 'short',
    });
    const tree = buildTree(
      [
        {
          name: 'Bob',
          identifier: commentIdentifier(S, '0', 'tttttttttttt'),
          created: 1,
          size: 200,
          metadata: { description },
        },
        {
          name: 'Eve',
          identifier: commentIdentifier(S, '0', 'xxxxxxxxxxxx'),
          created: 2,
          size: 32,
          metadata: { description },
        },
      ],
      S
    );
    const [tipped, deleted] = tree.comments;
    expect(tipped.needsBody).toBe(true);
    expect(tipped.tip).toEqual({
      amountText: '5',
      sigStart: '5HzeBMBKyC4jWPv9',
    });
    expect(deleted.tip).toBeNull();
  });

  it('knows who the tips of a subject go to', () => {
    expect(
      subjectPublisher(tqc1Subjects.qdn('DOCUMENT', 'Simon James', ARTICLE))
    ).toBe('simon james');
    expect(subjectPublisher(tqc1Subjects.name('Alice'))).toBe('alice');
    expect(subjectPublisher(tqc1Subjects.qdn('APP', 'Torq'))).toBe('torq');
    expect(subjectPublisher(tqc1Subjects.tx(SIGNATURE))).toBeNull();
    expect(subjectPublisher(tqc1Subjects.block(5))).toBeNull();
    expect(subjectPublisher(tqc1Subjects.address('QabcAddress'))).toBeNull();
    expect(subjectPublisher(tqc1Subjects.group(7))).toBeNull();
    expect(subjectPublisher(tqc1Subjects.app('SubWire', 'home'))).toBeNull();
  });

  it('matches the test vector byte for byte', async () => {
    const subject = tqc1Subjects.qdn('DOCUMENT', 'Simon James', ARTICLE);
    expect(subject).toBe(`DOCUMENT:simon james\n${ARTICLE}`);
    expect(await threadKey(subject)).toBe('13e0162893117490');
    const answersKey = await nameKey('Simon James');
    expect(answersKey).toBe('435d51c8fc0d6319');
    const tip = { signature: SIGNATURE, amount: 5 };
    const text = 'Thanks for this one!';
    const description = buildDescription({
      app: 'SubWire',
      answersKey,
      tip: { amountText: tipAmountText(tip.amount), signature: tip.signature },
      text,
    });
    expect(description).toBe(
      '~tqc1~~a:SubWire~~r:435d51c8fc0d6319~~tip:5:5HzeBMBKyC4jWPv9~\nThanks for this one!'
    );
    expect(bytes(description)).toBe(82);
    const fromTorq = buildDescription({
      app: 'Torq',
      answersKey,
      tip: { amountText: '5', signature: SIGNATURE },
      text,
    });
    expect(bytes(fromTorq)).toBe(79);
    const body = buildBody({ text, extras: bodyTipField(tip) });
    expect(body).toBe(
      `{"tqc":1,"text":"Thanks for this one!","tip":{"signature":"${SIGNATURE}","amount":5}}`
    );
    expect(bytes(body)).toBe(161);
    expect(bodyGoesOnChain(body)).toBe(true);
    expect(bytes(buildBody({ text: '', extras: bodyTipField(tip) }))).toBe(141);
  });
});
