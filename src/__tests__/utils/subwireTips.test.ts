import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildSubjectRecord,
  commentIdentifier,
  threadKey,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';
import {
  addTqc1Pending,
  fetchThreadRows,
  pendingTqc1States,
  prepareTqc1Comment,
  resetTqc1Cache,
  utf8ToBase64,
} from '../../utils/tqc1Qdn';
import { resetChainPaymentCaches } from '../../utils/chainPayments';
import {
  canAffordTip,
  getOwnSubwireTips,
  parseSubwireTipRow,
  parseTipAmount,
  resetSubwireTipStore,
  retrySubwireTip,
  retrySubwireTips,
  sendSubwireTip,
  settleOwnSubwireTips,
  subwireTipErrorMessage,
  tipFees,
  tipResourceCount,
  tipSendMayStillGo,
  type OwnSubwireTip,
} from '../../utils/subwireTips';

const SIGNATURE =
  '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';
const OTHER_SIGNATURE = SIGNATURE.split('').reverse().join('');
const ARTICLE = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-AbCdEfGhIjKlMnO-v1';
const OTHER_ARTICLE = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-ZyXwVuTsRqPoNmL-v1';
const AUTHOR = 'Simon James';
const TIPPER = 'Bob';
const SUBJECT = tqc1Subjects.qdn('DOCUMENT', AUTHOR, ARTICLE);
const OTHER_SUBJECT = tqc1Subjects.qdn('DOCUMENT', AUTHOR, OTHER_ARTICLE);
const S = '13e0162893117490';
const PREFIX = '~9skMnMrCxbtmFWQUJd.awLjUdUX';
const OWNERS: Record<string, string> = {
  'simon james': 'QSimonJamesAddress',
  bob: 'QBobAddress',
  alice: 'QAliceAddress',
};
const STORAGE_KEY = 'torq_unrecorded_tips';
const WORDS = 'Thanks for this one!';
const HOUR = 60 * 60_000;
const START = 1_765_000_000_000;

/** SubWire's hash, faked with the spec's values for the test article. */
const hash = async (value: string) =>
  value === 'tip'
    ? '~9skMnMrCxbtmF'
    : value === ARTICLE
      ? 'WQUJd.awLjUdUX'
      : `h${value.length}${value.slice(-6)}`;

type Answer = unknown | ((params: Record<string, unknown>) => unknown);

let sendResult: unknown;
let publishAnswers: Answer[] = [];
let threadRows: Tqc1Row[] = [];
let recordRows: Record<string, unknown>[] = [];
let paymentSearch: Record<string, unknown>[] = [];

const request = vi.fn(async (params: Record<string, unknown>) => {
  if (params.action === 'SEND_COIN') {
    if (sendResult instanceof Error) throw sendResult;
    return sendResult;
  }
  if (String(params.action).startsWith('PUBLISH')) {
    const answer = publishAnswers.shift();
    const value = typeof answer === 'function' ? answer(params) : answer;
    if (value instanceof Error) throw value;
    return value ?? true;
  }
  if (params.action === 'SEARCH_QDN_RESOURCES') {
    if (params.service === 'DOCUMENT') return recordRows;
    if (String(params.identifier).startsWith('tqc1-')) return threadRows;
    return [];
  }
  return undefined;
});

const fetchMock = vi.fn(async (url: string) => {
  const name = /^\/names\/(.+)$/.exec(url);
  if (name) {
    const owner = OWNERS[decodeURIComponent(name[1]).toLowerCase()];
    return owner
      ? new Response(JSON.stringify({ owner }), { status: 200 })
      : new Response('{}', { status: 404 });
  }
  if (url.startsWith('/transactions/search?')) {
    return new Response(JSON.stringify(paymentSearch), { status: 200 });
  }
  return new Response('{}', { status: 404 });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  localStorage.clear();
  resetTqc1Cache();
  resetSubwireTipStore();
  resetChainPaymentCaches();
  sendResult = { signature: SIGNATURE };
  publishAnswers = [];
  threadRows = [];
  recordRows = [];
  paymentSearch = [];
  request.mockClear();
  fetchMock.mockClear();
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = request;
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const calls = (action?: string) =>
  request.mock.calls
    .map(([params]) => params)
    .filter((params) => !action || params.action === action);

const publishes = () =>
  calls().filter((params) => String(params.action).startsWith('PUBLISH'));

/** The resources of a publish request, one or many. */
const resourcesOf = (params: Record<string, unknown>) =>
  (params.action === 'PUBLISH_QDN_RESOURCE'
    ? [params]
    : (params.resources as Record<string, unknown>[])) as Record<
    string,
    string
  >[];

const decode = (data64: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(data64), (c) => c.charCodeAt(0))
  );

/** A published resource as search lists it a little later. */
const listed = (resource: Record<string, string>, created = Date.now()) => ({
  name: resource.name,
  identifier: resource.identifier,
  service: resource.service,
  size: decode(resource.data64).length,
  created,
  updated: null,
  metadata: { title: resource.title, description: resource.description },
});

/** Hub's answer when it published all but these resources. */
const failing =
  (...match: ((r: Record<string, string>) => boolean)[]) =>
  (params: Record<string, unknown>) => ({
    message: 'Some resources could not be published',
    error: {
      unsuccessfulPublishes: resourcesOf(params)
        .filter((resource) => match.some((m) => m(resource)))
        .map((resource) => ({
          identifier: resource.identifier,
          service: resource.service,
          name: resource.name.toUpperCase(),
          reason: 'Failed',
        })),
    },
  });

const isComment = (r: Record<string, string>) =>
  r.service === 'COMMENT' && !r.identifier.endsWith('-subject');
const isSubject = (r: Record<string, string>) =>
  r.identifier.endsWith('-subject');
const isRecord = (r: Record<string, string>) => r.service === 'DOCUMENT';

const tip = (overrides: Partial<Parameters<typeof sendSubwireTip>[0]> = {}) =>
  sendSubwireTip({
    name: TIPPER,
    sender: OWNERS.bob,
    article: ARTICLE,
    author: AUTHOR,
    amount: 5,
    text: WORDS,
    hash,
    ...overrides,
  });

const stored = () =>
  JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<
    string,
    Record<string, unknown>[]
  >;

const ownTip = () => getOwnSubwireTips(ARTICLE)[0] as OwnSubwireTip;

describe('the tip record', () => {
  it('publishes the record SubWire reads, with the exact amount paid', async () => {
    const done = await tip({ text: '' });

    expect(calls('SEND_COIN')).toEqual([
      {
        action: 'SEND_COIN',
        coin: 'QORT',
        recipient: OWNERS['simon james'],
        amount: 5,
      },
    ]);
    // With no words, the tip is the record alone.
    const [publish] = publishes();
    expect(publishes()).toHaveLength(1);
    expect(publish.action).toBe('PUBLISH_QDN_RESOURCE');
    expect(publish.service).toBe('DOCUMENT');
    expect(publish.name).toBe(TIPPER);
    expect(publish.title).toBe('tip');
    const identifier = String(publish.identifier);
    expect(identifier.startsWith(PREFIX)).toBe(true);
    expect(identifier).toHaveLength(PREFIX.length + 8);
    expect(identifier.slice(PREFIX.length)).toMatch(/^[A-Za-z0-9]{8}$/);
    expect(publish.description).toBe(
      `~sig${SIGNATURE}~,~p${ARTICLE}~,~to${AUTHOR}~,~a5~`
    );
    const body = JSON.parse(decode(String(publish.data64)));
    expect(body).toEqual({
      signature: SIGNATURE,
      article: ARTICLE,
      author: AUTHOR,
      amount: 5,
      timestamp: START,
    });
    // SubWire's own reading of it.
    expect(
      parseSubwireTipRow(listed(publish as Record<string, string>), PREFIX)
    ).toMatchObject({ name: TIPPER, article: ARTICLE, amount: 5 });

    expect(done.status).toBe('recorded');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('pays fractions exactly, not rounded to whole QORT', async () => {
    await tip({ text: '', amount: 0.5 });
    expect(calls('SEND_COIN')[0].amount).toBe(0.5);
    expect(publishes()[0].description).toBe(
      `~sig${SIGNATURE}~,~p${ARTICLE}~,~to${AUTHOR}~,~a0.5~`
    );
  });

  it('pays nobody when the author has no address', async () => {
    await expect(tip({ author: 'Nobody' })).rejects.toThrow(
      "Couldn't find Nobody's address."
    );
    expect(calls('SEND_COIN')).toHaveLength(0);
  });

  it('pays nobody when the author is the tipper', async () => {
    await expect(tip({ sender: OWNERS['simon james'] })).rejects.toThrow(
      "You can't tip yourself."
    );
    expect(calls('SEND_COIN')).toHaveLength(0);
  });

  it('records nothing when Core refuses the payment', async () => {
    sendResult = { error: 1, message: 'Insufficient balance' };
    await expect(tip()).rejects.toEqual(sendResult);
    expect(publishes()).toHaveLength(0);
    expect(getOwnSubwireTips(ARTICLE)).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('warns for ten minutes after a payment request timed out', async () => {
    sendResult = new Error('The request timed out');
    await expect(tip()).rejects.toThrow('The request timed out');
    expect(publishes()).toHaveLength(0);
    expect(tipSendMayStillGo()).toBe(true);
    vi.setSystemTime(START + 10 * 60_000 + 1);
    expect(tipSendMayStillGo()).toBe(false);
  });
});

describe('a tip with words', () => {
  it('pays once, then sends the record, the comment and the subject record in one request', async () => {
    let paid = 0;
    const done = await tip({ onPaid: () => (paid += 1) });
    expect(paid).toBe(1);
    expect(await threadKey(SUBJECT)).toBe(S);

    const actions = calls().map((params) => params.action);
    // The thread is looked at before paying, then nothing else is searched.
    expect(actions).toEqual([
      'SEARCH_QDN_RESOURCES',
      'SEND_COIN',
      'PUBLISH_MULTIPLE_QDN_RESOURCES',
    ]);
    const resources = resourcesOf(publishes()[0]);
    expect(resources.map((r) => [r.service, r.name])).toEqual([
      ['DOCUMENT', TIPPER],
      ['COMMENT', TIPPER],
      ['COMMENT', TIPPER],
    ]);
    const [, comment, subject] = resources;
    const C = done.tipComment?.C as string;
    expect(comment.identifier).toBe(commentIdentifier(S, '0', C));
    expect(comment.description).toBe(
      `~tqc1~~a:Torq~~r:435d51c8fc0d6319~~tip:5:5HzeBMBKyC4jWPv9~\n${WORDS}`
    );
    expect(new TextEncoder().encode(comment.description)).toHaveLength(79);
    const body = decode(comment.data64);
    expect(body).toBe(
      `{"tqc":1,"text":"${WORDS}","tip":{"signature":"${SIGNATURE}","amount":5}}`
    );
    expect(new TextEncoder().encode(body)).toHaveLength(161);
    expect(subject.identifier).toBe(`tqc1-${S}-subject`);
    expect(subject.description).toBe(
      buildSubjectRecord(SUBJECT, S).description
    );

    expect(done.status).toBe('recorded');
    expect(done.tipComment).toMatchObject({
      published: true,
      subjectSent: true,
    });
    // The comment shows at once, as Hub published it.
    expect(pendingTqc1States(S).get(comment.identifier)).toBe('syncing');
  });

  it('leaves out the subject record when the thread has one', async () => {
    threadRows = [
      listed({
        name: 'Alice',
        identifier: `tqc1-${S}-subject`,
        service: 'COMMENT',
        data64: utf8ToBase64(buildSubjectRecord(SUBJECT, S).body),
        description: buildSubjectRecord(SUBJECT, S).description,
      }) as Tqc1Row,
    ];
    await tip();
    expect(resourcesOf(publishes()[0]).map((r) => r.service)).toEqual([
      'DOCUMENT',
      'COMMENT',
    ]);
  });

  it('finds the payment through the transaction search, never one another tab used', async () => {
    sendResult = true;
    // Another tab tied the first payment to its own tip.
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        [OWNERS.bob]: [
          {
            key: 'other-tab',
            name: TIPPER,
            article: OTHER_ARTICLE,
            author: AUTHOR,
            amount: 5,
            signature: SIGNATURE,
            sender: OWNERS.bob,
            recipient: OWNERS['simon james'],
            since: START - 1000,
            created: START - 1000,
          },
        ],
      })
    );
    const payment = (signature: string, timestamp: number, amount = '5') => ({
      type: 'PAYMENT',
      signature,
      creatorAddress: OWNERS.bob,
      recipient: OWNERS['simon james'],
      amount,
      timestamp,
    });
    paymentSearch = [
      payment(OTHER_SIGNATURE, START + 2000),
      payment(SIGNATURE, START + 1000),
      payment(SIGNATURE.slice(0, 80) + 'abcdefgh', START + 500, '4'),
    ];
    const done = await tip({ text: '' });

    const search = fetchMock.mock.calls
      .map(([url]) => String(url))
      .find((url) => url.startsWith('/transactions/search?'));
    expect(search).toBe(
      `/transactions/search?txType=PAYMENT&address=${OWNERS.bob}&confirmationStatus=BOTH&reverse=true&limit=10`
    );
    expect(done.signature).toBe(OTHER_SIGNATURE);
    expect(String(publishes()[0].description)).toContain(
      `~sig${OTHER_SIGNATURE}~`
    );
    // The other tab's entry is still there.
    expect(stored()[OWNERS.bob].map((entry) => entry.key)).toEqual([
      'other-tab',
    ]);
  });
});

describe('a request that partly fails', () => {
  it('sends only the comment again when only the comment failed', async () => {
    publishAnswers = [failing(isComment)];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const first = resourcesOf(publishes()[0]);
    const comment = first[1];

    expect(ownTip()).toMatchObject({
      status: 'unrecorded',
      recordPublished: true,
      tipComment: { published: false, subjectSent: true },
    });
    // The failed comment isn't shown as sent; the subject record is.
    expect(pendingTqc1States(S).has(comment.identifier)).toBe(false);
    expect(pendingTqc1States(S).get(`tqc1-${S}-subject`)).toBe('syncing');
    expect(stored()[OWNERS.bob]).toHaveLength(1);

    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);

    expect(calls('SEND_COIN')).toHaveLength(1);
    expect(publishes()).toHaveLength(2);
    const retry = publishes()[1];
    // subjectSent: the subject record isn't sent twice.
    expect(retry.action).toBe('PUBLISH_QDN_RESOURCE');
    expect(retry.identifier).toBe(comment.identifier);
    expect(retry.description).toBe(comment.description);
    expect(retry.data64).toBe(comment.data64);
    expect(ownTip().status).toBe('recorded');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('keeps everything for a retry when the second approval is declined', async () => {
    publishAnswers = [new Error('User declined request')];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const first = resourcesOf(publishes()[0]);
    expect(ownTip()).toMatchObject({
      status: 'unrecorded',
      signature: SIGNATURE,
      identifier: first[0].identifier,
    });
    expect(ownTip().recordPublished).toBeFalsy();
    expect(ownTip().tipComment?.published).toBe(false);
    expect(pendingTqc1States(S).size).toBe(0);

    // A reload in between: the stored tip comes back.
    resetSubwireTipStore({ keepStorage: true });
    resetTqc1Cache({ keepStorage: true });
    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);

    expect(calls('SEND_COIN')).toHaveLength(1);
    const again = resourcesOf(publishes()[1]);
    expect(again.map((r) => r.identifier)).toEqual(
      first.map((r) => r.identifier)
    );
    expect(again[1].description).toBe(first[1].description);
    expect(ownTip().status).toBe('recorded');
  });

  it('sends nothing when the retry finds the record and comment listed', async () => {
    publishAnswers = [{ error: 'Something went wrong' }];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const first = resourcesOf(publishes()[0]);
    // Hub published all of it after all.
    recordRows = [listed(first[0])];
    threadRows = [listed(first[1]), listed(first[2])] as Tqc1Row[];

    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);

    expect(publishes()).toHaveLength(1);
    const recordSearch = calls('SEARCH_QDN_RESOURCES').find(
      (params) => params.service === 'DOCUMENT'
    );
    expect(recordSearch).toMatchObject({
      identifier: first[0].identifier,
      name: TIPPER,
      exactMatchNames: true,
    });
    expect(ownTip().status).toBe('recorded');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('sends only the subject record when the retry finds the record and comment listed', async () => {
    publishAnswers = [{ error: 'Something went wrong' }];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const first = resourcesOf(publishes()[0]);
    recordRows = [listed(first[0])];
    threadRows = [listed(first[1])] as Tqc1Row[];

    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);

    expect(publishes()).toHaveLength(2);
    const retry = publishes()[1];
    expect(retry.action).toBe('PUBLISH_QDN_RESOURCE');
    expect(retry.identifier).toBe(`tqc1-${S}-subject`);
    expect(retry.name).toBe(TIPPER);
    expect(ownTip().status).toBe('recorded');
  });

  it('counts the tip as sent when only the subject record failed', async () => {
    publishAnswers = [failing(isSubject)];
    const done = await tip();
    expect(done.status).toBe('unrecorded');
    expect(done.recordPublished).toBe(true);
    expect(done.tipComment).toMatchObject({
      published: true,
      subjectPending: true,
    });
    expect(done.tipComment?.subjectSent).toBeUndefined();
    expect(stored()[OWNERS.bob][0].tipComment).toMatchObject({
      subjectPending: true,
    });

    // Only the subject record, and no payment, on the retry.
    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'subject', hash);
    expect(calls('SEND_COIN')).toHaveLength(1);
    const retry = publishes()[1];
    expect(retry.action).toBe('PUBLISH_QDN_RESOURCE');
    expect(retry.identifier).toBe(`tqc1-${S}-subject`);
    expect(retry.name).toBe(TIPPER);
    expect(ownTip().status).toBe('recorded');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("ends a waiting subject record when another name's valid one is listed", async () => {
    publishAnswers = [failing(isSubject)];
    await tip();
    const record = buildSubjectRecord(SUBJECT, S);
    threadRows = [
      listed({
        name: 'Alice',
        identifier: record.identifier,
        service: 'COMMENT',
        data64: utf8ToBase64(record.body),
        description: record.description,
      }) as Tqc1Row,
    ];
    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'subject', hash);
    expect(publishes()).toHaveLength(1);
    expect(ownTip().status).toBe('recorded');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("doesn't count a subject record that names another subject", async () => {
    publishAnswers = [failing(isSubject)];
    await tip();
    const wrong = buildSubjectRecord(OTHER_SUBJECT, S);
    threadRows = [
      listed({
        name: 'Alice',
        identifier: `tqc1-${S}-subject`,
        service: 'COMMENT',
        data64: utf8ToBase64(wrong.body),
        description: wrong.description,
      }) as Tqc1Row,
    ];
    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'subject', hash);
    expect(publishes()).toHaveLength(2);
    expect(publishes()[1].identifier).toBe(`tqc1-${S}-subject`);
  });

  it('says so when the subject record fails again on its retry', async () => {
    publishAnswers = [failing(isSubject), new Error('Publish failed')];
    await tip();
    await expect(
      retrySubwireTips(getOwnSubwireTips(ARTICLE), 'subject', hash)
    ).rejects.toThrow('subject-unpublished');
    expect(subwireTipErrorMessage(new Error('subject-unpublished'))).toBe(
      "Your tip and comment are published, but other apps can't tell yet which article your comment is on. Try again later."
    );
    expect(ownTip().tipComment?.subjectPending).toBe(true);
  });

  it('sends both again when the comment and its subject record failed together', async () => {
    publishAnswers = [failing(isComment, isSubject)];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    expect(ownTip().recordPublished).toBe(true);
    expect(ownTip().tipComment?.subjectPending).toBeUndefined();

    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);
    const retry = resourcesOf(publishes()[1]);
    expect(retry.map((r) => r.identifier)).toEqual([
      commentIdentifier(S, '0', ownTip().tipComment?.C as string),
      `tqc1-${S}-subject`,
    ]);
    expect(ownTip().status).toBe('recorded');
  });

  it('sends only the record again when only the record failed', async () => {
    publishAnswers = [failing(isRecord)];
    await expect(tip()).rejects.toThrow('record-unpublished');
    expect(subwireTipErrorMessage(new Error('record-unpublished'))).toBe(
      "Your tip was sent, but it isn't shown on the article yet."
    );
    const first = resourcesOf(publishes()[0]);
    expect(ownTip()).toMatchObject({
      recordPublished: false,
      tipComment: { published: true, subjectSent: true },
    });

    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);
    const retry = publishes()[1];
    expect(retry.action).toBe('PUBLISH_QDN_RESOURCE');
    expect(retry.identifier).toBe(first[0].identifier);
    expect(retry.description).toBe(first[0].description);
    expect(calls('SEND_COIN')).toHaveLength(1);
    expect(ownTip().status).toBe('recorded');
  });

  it('treats failures that match nothing sent as the whole request failing', async () => {
    publishAnswers = [
      {
        message: 'Some resources could not be published',
        error: {
          unsuccessfulPublishes: [
            { identifier: 'tqc1-0000000000000000-subject', reason: 'Failed' },
          ],
        },
      },
    ];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    expect(ownTip().recordPublished).toBeFalsy();
    expect(ownTip().tipComment?.published).toBe(false);
  });

  it('matches failures by identifier when Hub gives no service or name', async () => {
    publishAnswers = [
      (params: Record<string, unknown>) => ({
        error: {
          unsuccessfulPublishes: [
            { identifier: resourcesOf(params)[0].identifier, reason: 'Failed' },
          ],
        },
      }),
    ];
    await expect(tip()).rejects.toThrow('record-unpublished');
    expect(ownTip().recordPublished).toBe(false);
    expect(ownTip().tipComment).toMatchObject({
      published: true,
      subjectSent: true,
    });
  });
});

describe('retries over several tips', () => {
  it('sends only what the label names, oldest first', async () => {
    // An older tip lacking only its subject record...
    publishAnswers = [failing(isSubject)];
    await tip();
    // ...and a newer one lacking its record.
    vi.setSystemTime(START + 60_000);
    publishAnswers = [new Error('User declined request')];
    await expect(tip({ text: '' })).rejects.toThrow('User declined request');
    const [older, newer] = getOwnSubwireTips(ARTICLE);

    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);

    const retry = publishes()[2];
    expect(retry.action).toBe('PUBLISH_QDN_RESOURCE');
    expect(retry.identifier).toBe(newer.identifier);
    const [olderAfter, newerAfter] = getOwnSubwireTips(ARTICLE);
    expect(newerAfter.status).toBe('recorded');
    expect(olderAfter.tipComment?.subjectPending).toBe(true);
    expect(olderAfter.key).toBe(older.key);
  });

  it("doesn't stop at a subject record that fails after its tip's record went out", async () => {
    publishAnswers = [{ error: 'Something went wrong' }];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const first = resourcesOf(publishes()[0]);
    // Its comment went out after all; its record and subject record didn't.
    threadRows = [listed(first[1])] as Tqc1Row[];
    vi.setSystemTime(START + 60_000);
    publishAnswers = [new Error('User declined request')];
    await expect(tip({ text: '' })).rejects.toThrow('User declined request');
    const newer = getOwnSubwireTips(ARTICLE)[1];

    publishAnswers = [failing(isSubject), true];
    await expect(
      retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash)
    ).rejects.toThrow('subject-unpublished');

    const [, olderRetry, newerRetry] = publishes().slice(1);
    expect(resourcesOf(olderRetry).map((r) => r.identifier)).toEqual([
      first[0].identifier,
      `tqc1-${S}-subject`,
    ]);
    expect(newerRetry.identifier).toBe(newer.identifier);
    const [olderAfter, newerAfter] = getOwnSubwireTips(ARTICLE);
    expect(olderAfter).toMatchObject({
      recordPublished: true,
      tipComment: { published: true, subjectPending: true },
    });
    expect(newerAfter.status).toBe('recorded');
  });

  it('stops at the first failure of anything else', async () => {
    publishAnswers = [new Error('User declined request')];
    await expect(tip({ text: '' })).rejects.toThrow();
    vi.setSystemTime(START + 60_000);
    publishAnswers = [new Error('User declined request')];
    await expect(tip({ text: '' })).rejects.toThrow();

    publishAnswers = [new Error('User declined request')];
    await expect(
      retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash)
    ).rejects.toThrow('User declined request');
    expect(publishes()).toHaveLength(3);
  });
});

describe('expiry', () => {
  it('retries up to 23.5 hours after paying, then drops the tip', async () => {
    publishAnswers = [new Error('User declined request')];
    await expect(tip({ text: '' })).rejects.toThrow();
    vi.setSystemTime(START + 23.5 * HOUR + 60_000);

    await expect(retrySubwireTip(ownTip(), hash)).rejects.toThrow(
      'tip-expired'
    );
    expect(subwireTipErrorMessage(new Error('tip-expired'))).toBe(
      'Your tip was paid but can no longer be shown on the article.'
    );
    expect(publishes()).toHaveLength(1);
    expect(getOwnSubwireTips(ARTICLE)).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('still sends a subject record after that, in the same session', async () => {
    publishAnswers = [failing(isSubject)];
    await tip();
    vi.setSystemTime(START + 23.5 * HOUR + 60_000);
    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'subject', hash);
    expect(publishes()[1].identifier).toBe(`tqc1-${S}-subject`);
    expect(ownTip().status).toBe('recorded');
  });
});

describe('settling from the thread search', () => {
  it('marks a listed comment published, its subject record still to send', async () => {
    publishAnswers = [{ error: 'Something went wrong' }];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const first = resourcesOf(publishes()[0]);
    threadRows = [listed(first[1])] as Tqc1Row[];
    // The panel's search leaves the rows in the cache.
    await fetchThreadRows(S, { fresh: true });
    const searches = calls('SEARCH_QDN_RESOURCES').length;

    await settleOwnSubwireTips(ARTICLE, AUTHOR);

    expect(calls('SEARCH_QDN_RESOURCES')).toHaveLength(searches);
    expect(ownTip().tipComment).toMatchObject({
      published: true,
      subjectPending: true,
    });
    expect(stored()[OWNERS.bob][0].tipComment).toMatchObject({
      published: true,
      subjectPending: true,
    });
  });

  it('leaves the subject record alone when it went out with the tip', async () => {
    publishAnswers = [failing(isComment)];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const first = resourcesOf(publishes()[0]);
    // Search lists the comment but not yet the subject record.
    resetTqc1Cache();
    threadRows = [listed(first[1])] as Tqc1Row[];
    const rows = await fetchThreadRows(S, { fresh: true });

    await settleOwnSubwireTips(ARTICLE, AUTHOR, rows);

    expect(ownTip().tipComment?.published).toBe(true);
    expect(ownTip().tipComment?.subjectPending).toBeUndefined();
    expect(ownTip().status).toBe('recorded');
  });

  it('changes nothing without rows', async () => {
    publishAnswers = [{ error: 'Something went wrong' }];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    await settleOwnSubwireTips(ARTICLE, AUTHOR);
    expect(ownTip().tipComment?.published).toBe(false);
  });

  /** A tip whose comment Hub may have sent just before a reload. */
  async function reloadedWithComment(state: 'sending' | 'syncing') {
    publishAnswers = [{ error: 'Something went wrong' }];
    await expect(tip()).rejects.toThrow('comment-unpublished');
    const own = ownTip();
    const prepared = await prepareTqc1Comment({
      subject: SUBJECT,
      myName: TIPPER,
      text: WORDS,
      subjectPublisher: AUTHOR,
      tags: [],
      hasSubjectRecord: false,
      C: own.tipComment?.C as string,
      tip: { signature: own.signature, amount: own.amount },
    });
    addTqc1Pending(S, prepared.rows, state);
    resetSubwireTipStore({ keepStorage: true });
    resetTqc1Cache({ keepStorage: true });
    return prepared;
  }

  it('counts a comment saved before Hub answered only once search lists it', async () => {
    const prepared = await reloadedWithComment('sending');
    let rows = await fetchThreadRows(S, { fresh: true });
    // It still shows, as before the reload.
    expect(rows.map((row) => row.identifier)).toContain(prepared.identifier);
    await settleOwnSubwireTips(ARTICLE, AUTHOR, rows);
    expect(ownTip().tipComment?.published).toBe(false);

    threadRows = [
      listed(resourcesOf({ resources: prepared.resources })[0]),
    ] as Tqc1Row[];
    rows = await fetchThreadRows(S, { fresh: true });
    await settleOwnSubwireTips(ARTICLE, AUTHOR, rows);
    expect(ownTip().tipComment?.published).toBe(true);
  });

  it('counts a comment saved as published at once', async () => {
    await reloadedWithComment('syncing');
    const rows = await fetchThreadRows(S, { fresh: true });
    await settleOwnSubwireTips(ARTICLE, AUTHOR, rows);
    expect(ownTip().tipComment?.published).toBe(true);
    // Its subject record was saved as published too.
    expect(ownTip().tipComment?.subjectPending).toBeUndefined();
  });
});

describe('storage', () => {
  it("keeps another tab's entry when saving", async () => {
    const otherTab = {
      key: 'alice-tab',
      name: 'Alice',
      article: OTHER_ARTICLE,
      author: AUTHOR,
      amount: 1,
      signature: OTHER_SIGNATURE,
      sender: OWNERS.alice,
      recipient: OWNERS['simon james'],
      since: START,
      created: START,
    };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ [OWNERS.alice]: [otherTab] })
    );
    publishAnswers = [new Error('User declined request')];
    await expect(tip({ text: '' })).rejects.toThrow();
    expect(stored()[OWNERS.alice]).toEqual([otherTab]);
    expect(stored()[OWNERS.bob]).toHaveLength(1);

    await retrySubwireTips(getOwnSubwireTips(ARTICLE), 'publish', hash);
    expect(stored()).toEqual({ [OWNERS.alice]: [otherTab] });
  });
});

describe('the amount and its fees', () => {
  it('takes amounts above 0 with at most 8 decimals', () => {
    expect(parseTipAmount('5')).toBe(5);
    expect(parseTipAmount('0.00000001')).toBe(0.00000001);
    expect(parseTipAmount('0.000000001')).toBeNull();
    expect(parseTipAmount('0')).toBeNull();
    expect(parseTipAmount('1e3')).toBeNull();
    expect(parseTipAmount('-1')).toBeNull();
  });

  it('counts a fee for the payment and one per resource', () => {
    expect(tipResourceCount({ words: false, hasSubjectRecord: false })).toBe(1);
    expect(tipResourceCount({ words: true, hasSubjectRecord: true })).toBe(2);
    expect(tipResourceCount({ words: true, hasSubjectRecord: false })).toBe(3);
    expect(tipFees(3)).toBe(0.04);
    expect(canAffordTip(5.04, 5, 3)).toBe(true);
    expect(canAffordTip(5.03999999, 5, 3)).toBe(false);
    expect(canAffordTip(5.02, 5, 1)).toBe(true);
  });
});
