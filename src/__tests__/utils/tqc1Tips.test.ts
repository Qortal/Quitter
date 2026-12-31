import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDescription,
  buildSubjectRecord,
  buildTree,
  commentIdentifier,
  nameKey,
  threadKey,
  tqc1Subjects,
  type Tqc1Body,
  type Tqc1Node,
  type Tqc1Row,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import { resetChainPaymentCaches } from '../../utils/chainPayments';
import {
  checkCommentTips,
  paymentMatches,
  resetTqc1TipCaches,
} from '../../utils/tqc1Tips';
import { subwireTipPrefix } from '../../utils/subwireTips';

const SIGNATURE =
  '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';
const ARTICLE = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-AbCdEfGhIjKlMnO-v1';
const OTHER_ARTICLE = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-ZyXwVuTsRqPoNmL-v1';
const PUBLISHER = 'Simon James';
const SUBJECT = tqc1Subjects.qdn('DOCUMENT', PUBLISHER, ARTICLE);
const OTHER_SUBJECT = tqc1Subjects.qdn('DOCUMENT', PUBLISHER, OTHER_ARTICLE);
const OWNERS: Record<string, string> = {
  'simon james': 'QSimonJamesAddress',
  bob: 'QBobAddress',
  eve: 'QEveAddress',
};
const PAID_AT = 1_765_000_000_000;
const MINUTE = 60_000;

/** SubWire's hash, faked: the same value always gives the same text. */
const hash = async (value: string) =>
  value === 'tip' ? '~9skMnMrCxbtmF' : `h${value.length}${value.slice(-6)}`;

let payments: Record<string, unknown> = {};
let ownerLookups: string[] = [];
let commentRows: Tqc1Row[] = [];
let recordRows: Tqc1Row[] = [];
let subjectRows: Record<string, Tqc1Row[]> = {};
let bodies: Record<string, unknown> = {};
let failCommentSearch = false;

const request = vi.fn(async (params: Record<string, unknown>) => {
  if (params.action === 'FETCH_QDN_RESOURCE') {
    return bodies[`${params.name}|${params.identifier}`];
  }
  if (params.action !== 'SEARCH_QDN_RESOURCES') return true;
  const identifier = String(params.identifier);
  if (params.service === 'DOCUMENT') return recordRows;
  if (identifier.endsWith('-subject')) {
    return subjectRows[identifier.slice(5, 21)] ?? [];
  }
  if (identifier === 'tqc1-') {
    if (failCommentSearch) return { error: 'Search failed' };
    return commentRows.filter((row) =>
      String(row.metadata?.description ?? '').includes(
        String(params.description)
      )
    );
  }
  return [];
});

const fetchMock = vi.fn(async (url: string) => {
  const name = /^\/names\/(.+)$/.exec(url);
  if (name) {
    const owner = OWNERS[decodeURIComponent(name[1]).toLowerCase()];
    ownerLookups.push(decodeURIComponent(name[1]));
    return owner
      ? new Response(JSON.stringify({ owner }), { status: 200 })
      : new Response('{}', { status: 404 });
  }
  const tx = /^\/transactions\/signature\/(.+)$/.exec(url);
  if (tx) {
    const found = payments[decodeURIComponent(tx[1])];
    return found
      ? new Response(JSON.stringify(found), { status: 200 })
      : new Response('{}', { status: 404 });
  }
  return new Response('{}', { status: 404 });
});

beforeEach(() => {
  resetTqc1Cache();
  resetChainPaymentCaches();
  resetTqc1TipCaches();
  payments = {
    [SIGNATURE]: payment(),
  };
  ownerLookups = [];
  commentRows = [];
  recordRows = [];
  subjectRows = {};
  bodies = {};
  failCommentSearch = false;
  request.mockClear();
  fetchMock.mockClear();
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = request;
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
  vi.unstubAllGlobals();
});

function payment(overrides: Record<string, unknown> = {}) {
  return {
    type: 'PAYMENT',
    signature: SIGNATURE,
    creatorAddress: OWNERS.bob,
    recipient: OWNERS['simon james'],
    amount: '5.00000000',
    timestamp: PAID_AT,
    blockHeight: 1_900_000,
    ...overrides,
  };
}

interface CommentSpec {
  name?: string;
  C?: string;
  subject?: string;
  created?: number;
  signature?: string;
  amount?: number;
  amountText?: string;
}

/** A tipped comment's search row, with its body on the node. */
async function tippedComment({
  name = 'Bob',
  C = 'tttttttttttt',
  subject = SUBJECT,
  created = PAID_AT + MINUTE,
  signature = SIGNATURE,
  amount = 5,
  amountText = String(amount),
}: CommentSpec = {}): Promise<Tqc1Row> {
  const S = await threadKey(subject);
  const identifier = commentIdentifier(S, '0', C);
  const row: Tqc1Row = {
    name,
    identifier,
    service: 'COMMENT',
    created,
    size: 200,
    metadata: {
      description: buildDescription({
        app: 'SubWire',
        answersKey: await nameKey(PUBLISHER),
        tip: { amountText, signature },
        text: 'Thanks for this one!',
      }),
    },
  };
  bodies[`${name}|${identifier}`] = {
    tqc: 1,
    text: 'Thanks for this one!',
    tip: { signature, amount },
  };
  commentRows.push(row);
  return row;
}

async function giveSubjectRecord(subject: string) {
  const S = await threadKey(subject);
  const record = buildSubjectRecord(subject, S);
  subjectRows[S] = [
    {
      name: 'Alice',
      identifier: record.identifier,
      created: 1,
      size: 100,
      metadata: { description: record.description },
    },
  ];
}

async function subwireRecord(
  article: string,
  created: number,
  name = 'Bob'
): Promise<Tqc1Row> {
  const prefix = (await subwireTipPrefix(hash, article))!;
  const row: Tqc1Row = {
    name,
    identifier: `${prefix}AbCd1234`,
    service: 'DOCUMENT',
    created,
    size: 300,
    metadata: {
      description: `~sig${SIGNATURE}~,~p${article}~,~to${PUBLISHER}~,~a5~`,
    },
  };
  recordRows.push(row);
  return row;
}

async function check(
  rows: Tqc1Row[],
  {
    subject = SUBJECT,
    now = PAID_AT + 2 * MINUTE,
    bodyOf,
    withHash = true,
  }: {
    subject?: string;
    now?: number;
    bodyOf?: (node: Tqc1Node) => Tqc1Body | null | undefined;
    withHash?: boolean;
  } = {}
) {
  const S = await threadKey(subject);
  const tree = buildTree(rows, S, { owner: PUBLISHER });
  const nodes = [...tree.byC.values()];
  return checkCommentTips({
    S,
    publisher: PUBLISHER,
    nodes,
    bodyOf:
      bodyOf ??
      ((node) =>
        bodies[`${node.name}|${node.identifier}`] as Tqc1Body | undefined),
    hash: withHash ? hash : null,
    now,
  });
}

describe('a tipped comment against the chain', () => {
  it('counts a tip whose payment checks out and is in a block', async () => {
    const row = await tippedComment();
    const tips = await check([row]);
    expect(tips.get(row.identifier)).toMatchObject({
      name: 'Bob',
      signature: SIGNATURE,
      amount: 5,
      state: 'ok',
      hasRecord: false,
    });
  });

  it('shows nothing from the wrong sender, to the wrong recipient, or to the sender', async () => {
    const row = await tippedComment();
    payments[SIGNATURE] = payment({ creatorAddress: OWNERS.eve });
    expect((await check([row])).size).toBe(0);
    resetChainPaymentCaches();
    payments[SIGNATURE] = payment({ recipient: OWNERS.eve });
    expect((await check([row])).size).toBe(0);
    expect(
      paymentMatches(
        payment({ recipient: OWNERS.bob }),
        { amount: 5, created: PAID_AT + MINUTE },
        OWNERS.bob,
        OWNERS.bob
      )
    ).toBe(false);
  });

  it('needs the same amount, to the 8th decimal', async () => {
    const row = await tippedComment({ amount: 1.12345678 });
    payments[SIGNATURE] = payment({ amount: '1.12345679' });
    expect((await check([row])).size).toBe(0);
    resetChainPaymentCaches();
    payments[SIGNATURE] = payment({ amount: '1.12345678' });
    expect((await check([row])).get(row.identifier)?.state).toBe('ok');
  });

  it('needs the payment within 24 hours before and 10 minutes after the comment', () => {
    const tx = payment();
    const at = (lead: number) =>
      paymentMatches(
        tx,
        { amount: 5, created: PAID_AT + lead },
        OWNERS.bob,
        OWNERS['simon james']
      );
    expect(at(24 * 60 * MINUTE)).toBe(true);
    expect(at(24 * 60 * MINUTE + 1)).toBe(false);
    expect(at(-10 * MINUTE)).toBe(true);
    expect(at(-10 * MINUTE - 1)).toBe(false);
  });

  it('shows a payment not yet in a block as checking', async () => {
    const row = await tippedComment();
    payments[SIGNATURE] = payment({ blockHeight: undefined });
    expect((await check([row])).get(row.identifier)?.state).toBe('checking');
  });

  it('shows a missing payment as checking for 30 minutes, then plain', async () => {
    const row = await tippedComment();
    delete payments[SIGNATURE];
    const soon = await check([row], { now: PAID_AT + 20 * MINUTE });
    expect(soon.get(row.identifier)).toMatchObject({
      state: 'checking',
      amount: 5,
    });
    const late = await check([row], { now: PAID_AT + 32 * MINUTE });
    expect(late.has(row.identifier)).toBe(false);
  });

  it('shows a body not here yet as checking, and one that is not tqc1 as plain', async () => {
    const row = await tippedComment();
    const waiting = await check([row], { bodyOf: () => undefined });
    expect(waiting.get(row.identifier)).toMatchObject({
      state: 'checking',
      signature: '',
      amount: 5,
    });
    expect(
      (await check([row], { bodyOf: () => undefined, now: PAID_AT + HOUR() }))
        .size
    ).toBe(0);
    expect((await check([row], { bodyOf: () => null })).size).toBe(0);
  });

  it('shows nothing when the token and the body disagree', async () => {
    const row = await tippedComment();
    const tips = await check([row], {
      bodyOf: () => ({
        tqc: 1,
        text: 'x',
        tip: { signature: SIGNATURE, amount: 6 },
      }),
    });
    expect(tips.size).toBe(0);
  });

  it('shows no tip the publisher sent themself', async () => {
    const row = await tippedComment({ name: 'Simon James' });
    payments[SIGNATURE] = payment({ creatorAddress: OWNERS['simon james'] });
    expect((await check([row])).size).toBe(0);
  });

  it('counts a payment once in a thread, for its earliest comment', async () => {
    const first = await tippedComment({ C: 'aaaaaaaaaaaa' });
    const again = await tippedComment({
      C: 'bbbbbbbbbbbb',
      created: PAID_AT + 3 * MINUTE,
    });
    const copied = await tippedComment({
      name: 'Eve',
      C: 'cccccccccccc',
      created: PAID_AT + 30_000,
    });
    giveSubjectRecord(SUBJECT);
    const tips = await check([first, again, copied]);
    expect([...tips.keys()]).toEqual([first.identifier]);
  });

  it('shows the tip only in the thread that claimed the payment first', async () => {
    await giveSubjectRecord(SUBJECT);
    await giveSubjectRecord(OTHER_SUBJECT);
    const here = await tippedComment({ created: PAID_AT + 5 * MINUTE });
    const there = await tippedComment({
      subject: OTHER_SUBJECT,
      C: 'eeeeeeeeeeee',
      created: PAID_AT + 2 * MINUTE,
    });
    expect((await check([here])).size).toBe(0);
    const tips = await check([there], { subject: OTHER_SUBJECT });
    expect(tips.get(there.identifier)?.state).toBe('ok');
  });

  it('skips a claim in a thread without a subject record', async () => {
    const here = await tippedComment({ created: PAID_AT + 5 * MINUTE });
    await tippedComment({
      subject: OTHER_SUBJECT,
      C: 'eeeeeeeeeeee',
      created: PAID_AT + 2 * MINUTE,
    });
    // Neither thread has a subject record; this one's publisher is known.
    expect((await check([here])).get(here.identifier)?.state).toBe('ok');
  });

  it('leaves the tip to the article a SubWire record names first', async () => {
    const here = await tippedComment({ created: PAID_AT + 5 * MINUTE });
    await subwireRecord(OTHER_ARTICLE, PAID_AT + MINUTE);
    expect((await check([here])).size).toBe(0);
  });

  it('says when a SubWire record for this article holds too', async () => {
    const here = await tippedComment({ created: PAID_AT + 5 * MINUTE });
    await subwireRecord(ARTICLE, PAID_AT + MINUTE);
    const tips = await check([here]);
    expect(tips.get(here.identifier)).toMatchObject({
      state: 'ok',
      hasRecord: true,
    });
    // A record by someone else, whose payment doesn't check out, isn't one.
    resetTqc1TipCaches();
    recordRows = [];
    await subwireRecord(ARTICLE, PAID_AT + MINUTE, 'Eve');
    expect((await check([here])).get(here.identifier)?.hasRecord).toBe(false);
  });

  it('keeps a complete answer, and asks again after a failed search', async () => {
    const row = await tippedComment();
    const searches = () =>
      request.mock.calls.filter(
        ([p]) => p.action === 'SEARCH_QDN_RESOURCES' && p.identifier === 'tqc1-'
      ).length;
    failCommentSearch = true;
    expect((await check([row])).get(row.identifier)?.state).toBe('ok');
    await check([row]);
    expect(searches()).toBe(2);
    failCommentSearch = false;
    await check([row]);
    await check([row]);
    expect(searches()).toBe(3);
  });

  it('asks again each time without the hash, as records cannot be searched', async () => {
    const row = await tippedComment();
    await check([row], { withHash: false });
    await check([row], { withHash: false });
    expect(
      request.mock.calls.filter(([p]) => p.service === 'DOCUMENT')
    ).toHaveLength(0);
    expect(
      request.mock.calls.filter(([p]) => p.identifier === 'tqc1-')
    ).toHaveLength(2);
  });

  it('makes no request at all when no comment carries a tip', async () => {
    const S = await threadKey(SUBJECT);
    const plain: Tqc1Row = {
      name: 'Bob',
      identifier: commentIdentifier(S, '0', 'pppppppppppp'),
      created: PAID_AT,
      size: 64,
      metadata: { description: '~tqc1~\nNice' },
    };
    expect((await check([plain])).size).toBe(0);
    expect(request).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('carries no tips in a thread without a publisher', async () => {
    const row = await tippedComment();
    const S = await threadKey(SUBJECT);
    const tips = await checkCommentTips({
      S,
      publisher: null,
      nodes: buildTree([row], S).comments,
      bodyOf: () => undefined,
      hash,
    });
    expect(tips.size).toBe(0);
  });
});

function HOUR() {
  return 60 * MINUTE;
}
