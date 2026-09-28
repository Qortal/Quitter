import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadQAsset,
  loadQFund,
  parseRichQAppLink,
  qblogPostIdentifier,
  resetRichQAppCache,
} from '../../utils/qappRichLinks';

describe('parseRichQAppLink', () => {
  it('reads Q-Share shares and channels', () => {
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Share/share/Simon%20James/qshare_file_luciano_jk1SvZ_metadata'
      )
    ).toMatchObject({
      kind: 'qshare-share',
      name: 'Simon James',
      identifier: 'qshare_file_luciano_jk1SvZ_metadata',
    });
    // A FILE id opens the share it belongs to.
    expect(
      parseRichQAppLink('qortal://APP/qshare/share/Bob/qshare_file_x_ab12cd')
    ).toMatchObject({ identifier: 'qshare_file_x_ab12cd_metadata' });
    expect(
      parseRichQAppLink('qortal://APP/Q-Share/channel/TheRoberT')
    ).toMatchObject({ kind: 'qshare-channel', name: 'TheRoberT' });
  });

  it('reads Q-Blog posts, blogs and authors under both app names', () => {
    expect(
      parseRichQAppLink(
        'qortal://APP/qblog/living%20seed%20library/living%20seed%20library/arugula-to-zucchini-DrcvrB'
      )
    ).toMatchObject({
      kind: 'qblog-post',
      user: 'living seed library',
      blog: 'living seed library',
      postId: 'arugula-to-zucchini-DrcvrB',
    });
    expect(parseRichQAppLink('qortal://APP/Q-Blog/TheRoberT/Ro')).toMatchObject(
      { kind: 'qblog-blog', user: 'TheRoberT', blog: 'Ro' }
    );
    expect(parseRichQAppLink('qortal://APP/Q-Blog/TheRoberT')).toMatchObject({
      kind: 'qblog-user',
    });
    expect(parseRichQAppLink('qortal://APP/qblog/favorites')).toBeNull();
    expect(qblogPostIdentifier('Ro', 'From-hydrogen-cjwFwi')).toBe(
      'q-blog-Ro-post-From-hydrogen-cjwFwi'
    );
    expect(qblogPostIdentifier('Ro', 'q-blog-Ro-post-old-abc')).toBe(
      'q-blog-Ro-post-old-abc'
    );
  });

  it('reads Q-Mail, Q-Fund, Q-Assets and Q-Podcasts links', () => {
    expect(
      parseRichQAppLink('qortal://APP/Q-Mail/to/TheRoberT.')
    ).toMatchObject({ kind: 'qmail-to', name: 'TheRoberT' });
    expect(
      parseRichQAppLink(
        'qortal://APP/qfunds/crowdfund/Simon%20James/q-fund_crowdfund_qortal-go-20_K3NakB'
      )
    ).toMatchObject({
      kind: 'qfund',
      name: 'Simon James',
      identifier: 'q-fund_crowdfund_qortal-go-20_K3NakB',
    });
    expect(
      parseRichQAppLink('qortal://APP/Q-Assets/assetexplorer/6')
    ).toMatchObject({ kind: 'qasset', assetId: 6, trade: false });
    expect(parseRichQAppLink('qortal://APP/qassets/trade/43')).toMatchObject({
      kind: 'qasset',
      assetId: 43,
      trade: true,
    });
    expect(
      parseRichQAppLink('qortal://APP/Q-Assets/assetexplorer/abc')
    ).toBeNull();
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Podcasts/e/AgoristMarket%3A%3A44b83a51-7875-4325-800a-0b0cd7405de4'
      )
    ).toMatchObject({
      kind: 'qpodcast',
      name: 'AgoristMarket',
      episodeId: '44b83a51-7875-4325-800a-0b0cd7405de4',
    });
  });

  it('reads music and Q-Shop links', () => {
    expect(
      parseRichQAppLink('qortal://app/earbump/playlists/Bob/earbump_playlist_x')
    ).toMatchObject({
      kind: 'music-playlist',
      identifier: 'earbump_playlist_x',
    });
    expect(
      parseRichQAppLink('qortal://APP/Q-Music/songs/Ann/enjoymusic_song_1')
    ).toMatchObject({ kind: 'music-song', name: 'Ann' });
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Shop/ContrabandJoe/q-store-general-contraband/q-store-product-contraband-DsUvdjeohN/q-store-catalogue-contraband-cekGNlTZkL'
      )
    ).toMatchObject({
      kind: 'qshop-product',
      productId: 'q-store-product-contraband-DsUvdjeohN',
    });
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Store/ContrabandJoe/q-store-general-contraband'
      )
    ).toMatchObject({ kind: 'qshop-store' });
  });

  it('leaves other apps to the generic app card', () => {
    expect(parseRichQAppLink('qortal://APP/Q-Tube')).toBeNull();
    expect(parseRichQAppLink('qortal://APP/Q-Mail')).toBeNull();
    expect(parseRichQAppLink('qortal://WEBSITE/Biohackers')).toBeNull();
  });
});

describe('loaders', () => {
  const fetchMock = vi.fn();
  const json = (value: unknown) => ({
    ok: true,
    json: async () => value,
    text: async () => JSON.stringify(value),
  });

  beforeEach(() => {
    resetRichQAppCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adds up a crowdfund from the payments its AT received', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/arbitrary/DOCUMENT/')) {
        return json({
          title: 'Qortal GO 2.0',
          description: 'For the mobile app',
          createdAt: 1781214740612,
          coverImage: 'data:image/webp;base64,AAA',
          deployedAT: { aTAddress: 'AT1', goalValue: 6200 },
        });
      }
      if (url === '/at/AT1') return json({ sleepUntilHeight: 1100 });
      if (url === '/blocks/height') return json(1000);
      if (url.startsWith('/transactions/search')) {
        return json([
          { recipient: 'AT1', creatorAddress: 'QA', amount: '100' },
          { recipient: 'AT1', creatorAddress: 'QA', amount: '50' },
          { recipient: 'AT1', creatorAddress: 'QB', amount: '25.5' },
          { recipient: 'QOTHER', creatorAddress: 'AT1', amount: '1' },
        ]);
      }
      return { ok: false, json: async () => null, text: async () => '' };
    });

    const fund = await loadQFund('Simon James', 'q-fund_crowdfund_x');
    expect(fund).toMatchObject({
      title: 'Qortal GO 2.0',
      goal: 6200,
      raised: 175.5,
      donors: 2,
      status: 'active',
    });
    expect(fund?.secondsLeft).toBeCloseTo(100 * 72.8);
  });

  it('reads an asset with holders, prices and issuer', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/assets/info'))
        return json({
          name: 'Q-Asset',
          description: 'The showcase asset',
          quantity: 1000000000000000,
          isDivisible: true,
          owner: 'QOwner',
        });
      if (url.startsWith('/assets/balances')) return json([{}, {}, {}]);
      if (url.startsWith('/assets/trades/recent'))
        return json([{ amount: '3500', otherAmount: '621.25' }]);
      if (url.startsWith('/assets/orderbook/6/0'))
        return json([{ price: '0.25' }, { price: '0.192' }]);
      if (url.startsWith('/assets/transactions/6'))
        return json([{ creatorAddress: 'QIssuer', timestamp: 5 }]);
      if (url === '/names/primary/QIssuer') return json({ name: 'Jason' });
      return { ok: false, json: async () => null, text: async () => '' };
    });

    await expect(loadQAsset(6)).resolves.toMatchObject({
      name: 'Q-Asset',
      supply: 10_000_000,
      holders: 3,
      lastPrice: 0.1775,
      lowestAsk: 0.192,
      issuer: 'Jason',
      avatar: '/arbitrary/IMAGE/Jason/asset6_Q-Asset_aavatar',
    });
  });
});
