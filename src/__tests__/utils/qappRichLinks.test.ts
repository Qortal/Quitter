import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadQAsset,
  loadQFund,
  nameAuctionState,
  nameAuctionTerms,
  nameComesWith,
  parseRichQAppLink,
  qblogPostIdentifier,
  qshopCollectionStats,
  qshopDescriptionText,
  qshopProductCount,
  qshopProductPrices,
  qshopRatingFromRows,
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

describe('Q-Shop+ links', () => {
  it('reads shop and product links of Q-Shop+, keeping the app to open', () => {
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Shop+/Biohackers%20Corner/q-store-general-bhc'
      )
    ).toEqual({
      kind: 'qshop-store',
      url: 'qortal://APP/Q-Shop+/Biohackers%20Corner/q-store-general-bhc',
      app: 'Q-Shop+',
      user: 'Biohackers Corner',
      storeId: 'q-store-general-bhc',
    });
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Shop+/Biohackers%20Corner/q-store-general-bhc/q-store-product-bhc-wqazMQpHaL/q-store-catalogue-bhc-H9X2iZOp9B'
      )
    ).toMatchObject({
      kind: 'qshop-product',
      app: 'Q-Shop+',
      productId: 'q-store-product-bhc-wqazMQpHaL',
      catalogueId: 'q-store-catalogue-bhc-H9X2iZOp9B',
    });
  });

  it('reads a shared collection', () => {
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Shop+/Biohackers%20Corner/q-store-general-bhc?collection=Ey5s5Kkxsg'
      )
    ).toEqual({
      kind: 'qshop-collection',
      url: 'qortal://APP/Q-Shop+/Biohackers%20Corner/q-store-general-bhc?collection=Ey5s5Kkxsg',
      app: 'Q-Shop+',
      user: 'Biohackers Corner',
      storeId: 'q-store-general-bhc',
      collectionId: 'Ey5s5Kkxsg',
    });
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Shop+/Biohackers%20Corner/q-store-general-bhc?collection='
      )
    ).toMatchObject({ kind: 'qshop-store' });
  });

  it("counts a collection's products for sale and its lowest price", () => {
    const index = {
      products: {
        a: { status: 'AVAILABLE', priceQort: 90 },
        b: { status: 'OUT_OF_STOCK', priceQort: 40 },
        c: { status: 'RETIRED', priceQort: 5 },
        d: { status: 'AVAILABLE', priceQort: 20 },
        e: { status: 'AVAILABLE', priceQort: 300 },
      },
      deletedProducts: { d: 1 },
    };
    expect(
      qshopCollectionStats(['a', 'b', 'c', 'd', 'gone', 'a'], index)
    ).toEqual({ productCount: 2, fromQort: 40 });
    expect(qshopCollectionStats(['a'], null)).toEqual({
      productCount: null,
      fromQort: null,
    });
  });
});

describe('Q-Shop ratings', () => {
  it("counts each reviewer's latest review, never the owner's or another shop's", () => {
    const rating = qshopRatingFromRows(
      [
        {
          name: 'Ann',
          identifier: 'q-store-review-bhc-aaaaaaaaaa-20',
          created: 1,
        },
        {
          name: 'Ann',
          identifier: 'q-store-review-bhc-bbbbbbbbbb-50',
          created: 2,
        },
        {
          name: 'Ben',
          identifier: 'q-store-review-bhc-cccccccccc-40',
          created: 3,
        },
        {
          name: 'Shop Owner',
          identifier: 'q-store-review-bhc-dddddddddd-10',
          created: 4,
        },
        {
          name: 'Cy',
          identifier: 'q-store-review-bhc-2-eeeeeeeeee-10',
          created: 5,
        },
        {
          name: 'Di',
          identifier: 'q-store-review-bhc-ffffffffff-90',
          created: 6,
        },
      ],
      'bhc',
      'Shop Owner'
    );
    expect(rating).toEqual({ average: 4.5, count: 2 });
    expect(qshopRatingFromRows([], 'bhc', 'Shop Owner')).toBeNull();
  });

  it('counts products for sale', () => {
    expect(
      qshopProductCount({
        products: {
          a: { status: 'AVAILABLE' },
          b: { status: 'OUT_OF_STOCK' },
          c: { status: 'RETIRED' },
          d: { status: 'AVAILABLE' },
        },
        deletedProducts: { d: 1 },
      })
    ).toBe(2);
    expect(qshopProductCount(null)).toBeNull();
  });
});

describe('Q-Shop prices', () => {
  const store = { acceptedAssets: [{ id: 88, name: 'BHC Coin' }] };

  it('leads with QORT, then the shop currency and named Q-Assets', () => {
    expect(
      qshopProductPrices(
        {
          price: [
            { currency: 'qort', value: 90 },
            { currency: 'ASSET:88', value: 2100 },
            { currency: 'ASSET:5', value: 1 },
          ],
          fiatPrice: { currency: 'USD', value: 18 },
        },
        store
      )
    ).toEqual({
      price: [
        { currency: 'QORT', value: 90 },
        { currency: 'USD', value: 18, fiat: true },
        { currency: 'BHC Coin', value: 2100 },
      ],
    });
  });

  it('shows a sale against the price it was typed in', () => {
    expect(
      qshopProductPrices(
        {
          price: [{ currency: 'qort', value: 80 }],
          compareAt: { currency: 'QORT', value: 100 },
        },
        null
      ).was
    ).toEqual({ price: { currency: 'QORT', value: 100 }, percentOff: 20 });
    expect(
      qshopProductPrices(
        {
          price: [{ currency: 'qort', value: 80 }],
          compareAt: { currency: 'QORT', value: 60 },
        },
        null
      ).was
    ).toBeUndefined();
  });

  it('leaves video and file lines out of a description', () => {
    expect(
      qshopDescriptionText(
        'Video: Ghee AD.mp4 (qortal://VIDEO/Biohackers%20Corner/qwb-ghee-ad-xu0d1f)\nIcelandic ghee.\nPDF: Label (qortal://APP/Q-Share/share/x/y)'
      )
    ).toBe('Icelandic ghee.');
  });
});

describe('Q-Shop names for sale', () => {
  it('reads a name link in Q-Shop+ and in Q-Shop', () => {
    expect(parseRichQAppLink('qortal://APP/Q-Shop+/names/skiing')).toEqual({
      kind: 'qshop-name',
      url: 'qortal://APP/Q-Shop+/names/skiing',
      app: 'Q-Shop+',
      name: 'skiing',
    });
    expect(
      parseRichQAppLink('qortal://APP/Q-Shop/names/Simon%20James')
    ).toMatchObject({ kind: 'qshop-name', app: 'Q-Shop', name: 'Simon James' });
    expect(parseRichQAppLink('qortal://APP/Q-Shop+/names')).toBeNull();
  });

  it('reads every Q-Shop link the same once Q-Shop+ is merged into Q-Shop', () => {
    const base = 'qortal://APP/Q-Shop/Biohackers%20Corner/q-store-general-bhc';
    expect(parseRichQAppLink(base)).toMatchObject({
      kind: 'qshop-store',
      app: 'Q-Shop',
    });
    expect(parseRichQAppLink(`${base}?collection=Ey5s5Kkxsg`)).toMatchObject({
      kind: 'qshop-collection',
      app: 'Q-Shop',
    });
    expect(
      parseRichQAppLink(
        `${base}/q-store-product-bhc-wqazMQpHaL/q-store-catalogue-bhc-H9X2iZOp9B`
      )
    ).toMatchObject({ kind: 'qshop-product', app: 'Q-Shop' });
  });

  const owner = 'QfX9KhXnoB78v2D36j7nocKaYtzUYcyQyH';
  const listing = {
    name: 'skiing',
    identifier: 'q-store-nameauction',
    metadata: {
      title: 'Name auction',
      description: `nameauc:8I55J451;s:1000;e:100000;b:1;n:50;x:5;o:${owner}`,
    },
  };
  const bid = (who: string, amount: number, created: number, extra = {}) => ({
    name: who,
    identifier: `q-store-namebid-8I55J451-${who.slice(0, 6)}${created}`,
    created,
    metadata: { description: `bid:${amount};to:skiing` },
    ...extra,
  });

  it("reads an auction's terms, and none from a cancelled listing", () => {
    expect(nameAuctionTerms(listing)).toMatchObject({
      uid: '8I55J451',
      owner,
      start: 1000,
      end: 100000,
      startingBid: 1,
      buyNow: 50,
      extendMinutes: 5,
    });
    expect(
      nameAuctionTerms({
        ...listing,
        metadata: { title: 'deleted', description: 'deleted' },
      })
    ).toBeNull();
  });

  it('counts bids by Q-Shop+ rules and moves the end for a late one', () => {
    const terms = nameAuctionTerms(listing)!;
    const state = nameAuctionState(
      terms,
      [
        bid('Early', 5, 500),
        bid('Ann', 2, 2000),
        bid('Ben', 2.05, 3000),
        bid('Cy', 3, 4000),
        bid('skiing', 9, 5000),
        bid('Edit', 20, 6000, { updated: 7000 }),
        bid('Late', 4, 99000),
      ],
      'skiing',
      50000
    );
    expect(state).toMatchObject({
      phase: 'live',
      high: 4,
      bids: 3,
      end: 99000 + 5 * 60_000,
    });
  });

  it('ends an auction at a buy-now bid', () => {
    const terms = nameAuctionTerms(listing)!;
    expect(
      nameAuctionState(
        terms,
        [bid('Ann', 2, 2000), bid('Ben', 60, 3000), bid('Cy', 70, 4000)],
        'skiing',
        5000
      )
    ).toMatchObject({ phase: 'ended', high: 60, bids: 2, end: 3000 });
  });

  it('says what comes with a name', () => {
    expect(
      nameComesWith([
        { service: 'WEBSITE' },
        { service: 'WEBSITE', identifier: 'default' },
        { service: 'VIDEO', identifier: 'a' },
        { service: 'VIDEO', identifier: 'b' },
        { service: 'DOCUMENT', identifier: 'post' },
        { service: 'THUMBNAIL', identifier: 'qortal_avatar' },
      ])
    ).toEqual(['a website', '2 videos']);
    expect(nameComesWith([])).toEqual([]);
    expect(
      nameComesWith(
        Array.from({ length: 100 }, (_, index) => ({
          service: 'FILE',
          identifier: `f${index}`,
        }))
      )
    ).toEqual(['100+ files']);
  });
});
