import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadAssetOrder,
  loadBlock,
  loadQFundPage,
  parseRatingPoll,
  ratingAverage,
  ratingStars,
  readBlockInfo,
  readPollState,
} from '../../utils/chainLookups';
import { resetChainCache } from '../../utils/chainTx';
import {
  formatBytes,
  publishedThing,
  readableDescription,
} from '../../utils/chainPublish';
import { qdnServiceLabel, qdnServiceName } from '../../utils/qdnServices';

const AT = 'APr3tWBib5Ti77rm5NEggJcFt8pNem9bjq';

function reply(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  resetChainCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('polls', () => {
  const ratingPoll = {
    pollName: 'app-library-APP-rating-Q-Mail',
    description: 'Rating for APP Q-Mail',
    owner: 'Qowner',
    pollOptions: ['1', '2', '3', '4', '5', 'initialValue-5'].map(
      (optionName) => ({ optionName })
    ),
  };
  const ratingVotes = {
    totalVotes: 6,
    voteCounts: [
      { optionName: 'initialValue-5', voteCount: 0 },
      { optionName: '1', voteCount: 0 },
      { optionName: '2', voteCount: 1 },
      { optionName: '3', voteCount: 0 },
      { optionName: '4', voteCount: 0 },
      { optionName: '5', voteCount: 5 },
    ],
    votes: [{ optionIndex: 4, voterPublicKey: 'key1' }],
  };

  it("lines the node's counts up with the options", () => {
    expect(readPollState(ratingPoll, ratingVotes)).toEqual({
      pollName: 'app-library-APP-rating-Q-Mail',
      description: 'Rating for APP Q-Mail',
      owner: 'Qowner',
      options: ['1', '2', '3', '4', '5', 'initialValue-5'],
      counts: [0, 1, 0, 0, 5, 0],
      total: 6,
      votes: { key1: 4 },
    });
    expect(readPollState({ message: 'POLL_NO_EXISTS' }, null)).toBeNull();
  });

  it("reads Hub's rating polls", () => {
    expect(parseRatingPoll('app-library-WEBSITE-rating-My Site')).toEqual({
      service: 'WEBSITE',
      name: 'My Site',
    });
    expect(parseRatingPoll('qgram-b-XjdgQ1py-1794828328')).toBeNull();
    expect(ratingStars('4')).toBe(4);
    expect(ratingStars('initialValue-5')).toBe(5);
    expect(ratingStars('Red')).toBeNull();
    // Five 5s, one 2, and the creator's own 5.
    const poll = readPollState(ratingPoll, ratingVotes)!;
    expect(ratingAverage(poll)).toEqual({ average: 32 / 7, count: 7 });
  });
});

describe('asset orders', () => {
  it('keeps a closed order for good and asks again about an open one', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      reply(200, {
        amount: '3.00000000',
        fulfilled: '0.00000000',
        isClosed: url.endsWith('/closed'),
        isFulfilled: false,
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    try {
      await loadAssetOrder('closed');
      await loadAssetOrder('open');
      vi.advanceTimersByTime(61_000);
      await loadAssetOrder('closed');
      await loadAssetOrder('open');
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        '/assets/order/closed',
        '/assets/order/open',
        '/assets/order/open',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Q-Fund pages', () => {
  it('finds the crowdfund page that names the AT', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/transactions/search')) {
        return reply(200, [
          {
            type: 'DEPLOY_AT',
            signature: 'deploy',
            aTAddress: AT,
            aTType: 'crowdfund',
            tags: 'q-fund',
            description: 'help-me',
          },
        ]);
      }
      if (url.startsWith('/arbitrary/resources/search')) {
        expect(url).toContain(
          `identifier=${encodeURIComponent('q-fund_crowdfund_help-me')}&prefix=true`
        );
        return reply(200, [
          { name: 'Other', identifier: 'q-fund_crowdfund_help-me-too_x' },
          { name: 'Iffi', identifier: 'q-fund_crowdfund_help-me_CNpvEo' },
        ]);
      }
      if (url === '/arbitrary/DOCUMENT/Other/q-fund_crowdfund_help-me-too_x') {
        return reply(200, { deployedAT: { aTAddress: 'Aother' } });
      }
      if (url === '/arbitrary/DOCUMENT/Iffi/q-fund_crowdfund_help-me_CNpvEo') {
        return reply(200, { deployedAT: { aTAddress: AT } });
      }
      return reply(404);
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(loadQFundPage(AT)).resolves.toEqual({
      name: 'Iffi',
      identifier: 'q-fund_crowdfund_help-me_CNpvEo',
    });
  });

  it('finds none for an AT that is not a crowdfund', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        reply(200, [{ type: 'DEPLOY_AT', aTAddress: AT, aTType: 'ACCT' }])
      )
    );
    await expect(loadQFundPage(AT)).resolves.toBeNull();
  });
});

describe('blocks', () => {
  const block = {
    signature: 'blocksig',
    height: 2824768,
    timestamp: 1796739084997,
    transactionCount: 1,
    totalFees: '0.01003234',
    atCount: 167,
    onlineAccountsCount: 0,
    minterAddress: 'Qminter',
    minterLevel: 5,
  };

  it('reads a block', () => {
    expect(readBlockInfo(block)).toEqual({
      height: 2824768,
      signature: 'blocksig',
      timestamp: 1796739084997,
      minter: 'Qminter',
      minterLevel: 5,
      transactions: 1,
      atRuns: 167,
      fees: '0.01003234',
      onlineAccounts: 0,
    });
    expect(readBlockInfo({ error: 1 })).toBeNull();
  });

  it('asks by height or by signature', async () => {
    const fetchMock = vi.fn(async (_url: string) => reply(200, block));
    vi.stubGlobal('fetch', fetchMock);
    await loadBlock('2824768');
    await loadBlock('blocksig');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/blocks/byheight/2824768',
      '/blocks/signature/blocksig',
    ]);
  });
});

describe('QDN publishes', () => {
  it('names services by their number', () => {
    expect(qdnServiceName(800)).toBe('DOCUMENT');
    expect(qdnServiceName('1000')).toBe('APP');
    expect(qdnServiceName('video')).toBe('VIDEO');
    expect(qdnServiceName(12345)).toBe('');
    expect(qdnServiceLabel('BLOG_POST')).toBe('Blog post');
    expect(qdnServiceLabel('GAME')).toBe('Game');
    expect(qdnServiceLabel('CHAIN_DATA')).toBe('Chain data');
  });

  it('finds the card Torq already has for what was published', () => {
    expect(publishedThing('APP', 'Q-Mail', 'default')).toEqual({
      kind: 'app',
      url: 'qortal://APP/Q-Mail',
    });
    expect(publishedThing('WEBSITE', 'My Site', 'default')).toEqual({
      kind: 'app',
      url: 'qortal://WEBSITE/My%20Site',
    });
    expect(
      publishedThing('DOCUMENT', 'Iffi', 'q-fund_crowdfund_help-me_CNpvEo')
    ).toMatchObject({
      kind: 'rich',
      link: {
        kind: 'qfund',
        name: 'Iffi',
        identifier: 'q-fund_crowdfund_help-me_CNpvEo',
      },
    });
    expect(
      publishedThing('BLOG_POST', 'Ann', 'q-blog-travel-post-first-trip-x1')
    ).toMatchObject({
      kind: 'rich',
      link: {
        kind: 'qblog-post',
        user: 'Ann',
        blog: 'travel',
        postId: 'first-trip-x1',
      },
    });
    expect(publishedThing('AUDIO', 'Ann', 'enjoymusic_song_1')).toMatchObject({
      kind: 'rich',
      link: { kind: 'music-song', identifier: 'enjoymusic_song_1' },
    });
    expect(
      publishedThing(
        'DOCUMENT',
        'Ann',
        'qtube_vid_glenn-diesen_39fd72_metadata'
      )
    ).toEqual({ kind: 'qtube' });
    expect(publishedThing('IMAGE', 'Ann', 'avatar')).toEqual({
      kind: 'unknown',
    });
  });

  it('formats sizes and tidies Q-Tube descriptions', () => {
    expect(formatBytes(152432)).toBe('149 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(900)).toBe('900 bytes');
    expect(formatBytes(0)).toBe('');
    expect(
      readableDescription('**category:9;subcategory:;code:39fd72** 00:00 Intro')
    ).toBe('00:00 Intro');
  });
});
