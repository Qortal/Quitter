import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  coinOf,
  describeTransaction,
  formatAmount,
  isSellerOnline,
  loadMarketPrice,
  loadTrade,
  loadTransaction,
  nameSaleChange,
  pricePremium,
  readTradeInfo,
  resetChainCache,
  tradeChange,
  tradePrice,
  transactionTypeLabel,
  type ChainTx,
} from '../../utils/chainTx';

const AT = 'APWdyNR2FZbCWkeUk17pey2Quh3SdDSaSE';

function tx(fields: Partial<ChainTx> & { type: string }): ChainTx {
  return { signature: 'sig', creatorAddress: 'Qcreator', ...fields };
}

function reply(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('describeTransaction', () => {
  it('reads every signature of a trade as that trade', () => {
    expect(
      describeTransaction(
        tx({ type: 'DEPLOY_AT', aTAddress: AT, aTType: 'ACCT' })
      )
    ).toMatchObject({ kind: 'trade', atAddress: AT });
    expect(
      describeTransaction(tx({ type: 'AT', atAddress: AT, recipient: 'Qb' }))
    ).toMatchObject({ kind: 'trade', atAddress: AT });
    expect(
      describeTransaction(tx({ type: 'MESSAGE', recipient: AT }))
    ).toMatchObject({
      kind: 'trade',
      atAddress: AT,
      fallback: { kind: 'private' },
    });
  });

  it('keeps chats and messages to people private', () => {
    expect(describeTransaction(tx({ type: 'CHAT' }))).toEqual({
      kind: 'private',
    });
    expect(
      describeTransaction(
        tx({ type: 'MESSAGE', recipient: 'QeKt2DpDxUDbMbxRPPVPCaqGD9V93SB3W4' })
      )
    ).toEqual({ kind: 'private' });
  });

  it('shows an AT that is not a trade as a plain transaction', () => {
    expect(
      describeTransaction(
        tx({ type: 'DEPLOY_AT', aTAddress: AT, aTType: 'QFUND' })
      )
    ).toEqual({ kind: 'other', type: 'DEPLOY_AT', creator: 'Qcreator' });
  });

  it('reads name registrations, sales, purchases and renames', () => {
    expect(
      describeTransaction(tx({ type: 'REGISTER_NAME', name: 'Falcon' }))
    ).toEqual({ kind: 'name-register', name: 'Falcon', owner: 'Qcreator' });
    expect(
      describeTransaction(
        tx({
          type: 'BUY_NAME',
          name: 'Falcon',
          amount: '5.00000000',
          seller: 'Qseller',
        })
      )
    ).toEqual({
      kind: 'name-buy',
      name: 'Falcon',
      buyer: 'Qcreator',
      seller: 'Qseller',
      amount: '5.00000000',
    });
    expect(
      describeTransaction(
        tx({ type: 'SELL_NAME', name: 'Falcon', amount: '5.00000000' })
      )
    ).toEqual({
      kind: 'name-sell',
      name: 'Falcon',
      seller: 'Qcreator',
      amount: '5.00000000',
    });
    expect(
      describeTransaction(
        tx({ type: 'UPDATE_NAME', name: 'Old', newName: 'New' })
      )
    ).toEqual({
      kind: 'name-update',
      name: 'Old',
      newName: 'New',
      owner: 'Qcreator',
    });
  });

  it('reads payments of QORT and of assets', () => {
    expect(
      describeTransaction(
        tx({ type: 'PAYMENT', recipient: 'Qb', amount: '193.00000000' })
      )
    ).toEqual({
      kind: 'payment',
      sender: 'Qcreator',
      payments: [{ recipient: 'Qb', amount: '193.00000000', asset: 'QORT' }],
    });
    expect(
      describeTransaction(
        tx({
          type: 'TRANSFER_ASSET',
          recipient: 'Qb',
          amount: '3.25',
          assetId: 95,
          assetName: 'Contraband Coin',
        })
      )
    ).toMatchObject({
      payments: [{ asset: 'Contraband Coin', amount: '3.25' }],
    });
    expect(
      describeTransaction(
        tx({
          type: 'MULTI_PAYMENT',
          payments: [
            { recipient: 'Qb', amount: '1', assetId: 0 },
            { recipient: 'Qc', amount: '2', assetId: 7 },
          ],
        })
      )
    ).toMatchObject({
      payments: [
        { recipient: 'Qb', asset: 'QORT' },
        { recipient: 'Qc', asset: 'Asset #7' },
      ],
    });
  });

  it('shows everything else as a plain transaction', () => {
    expect(describeTransaction(tx({ type: 'JOIN_GROUP' }))).toEqual({
      kind: 'other',
      type: 'JOIN_GROUP',
      creator: 'Qcreator',
    });
    expect(transactionTypeLabel('JOIN_GROUP')).toBe('Joined a group');
    expect(transactionTypeLabel('SOME_NEW_TYPE')).toBe('Some new type');
  });
});

describe('trade details', () => {
  const completed = {
    qortalAtAddress: 'AQsU3Xs4JVxobi8oThFsHPTgVvVQ9kx9Hq',
    qortalCreator: 'QcKMRd52VET8FvT7N6LwqppXEd6gZo9da4',
    qortAmount: '10.00000000',
    qortalPartnerAddress: 'QjePmMGWkGx6LGuARGBY1PAR6K11nJbghN',
    qortalPartnerReceivingAddress: 'QNEzo5ZhDYavh94zPWmB9CAzM1TFtn5dGG',
    expectedForeignAmount: '0.03485000',
    mode: 'REDEEMED',
    foreignBlockchain: 'LITECOIN',
    creationTimestamp: 1793473739739,
  };

  it('reads the buyer from the receiving account, not the trade key', () => {
    expect(readTradeInfo(completed)).toEqual({
      atAddress: 'AQsU3Xs4JVxobi8oThFsHPTgVvVQ9kx9Hq',
      mode: 'REDEEMED',
      qortAmount: '10.00000000',
      foreignAmount: '0.03485000',
      blockchain: 'LITECOIN',
      seller: 'QcKMRd52VET8FvT7N6LwqppXEd6gZo9da4',
      buyer: 'QNEzo5ZhDYavh94zPWmB9CAzM1TFtn5dGG',
      created: 1793473739739,
      sellerOnlineUntil: null,
    });
  });

  it('has no buyer while the offer is open', () => {
    expect(
      readTradeInfo({
        ...completed,
        mode: 'OFFERING',
        qortalPartnerAddress: '1111111111111111111111111',
        qortalPartnerReceivingAddress: '1111111111111111111111111',
      })?.buyer
    ).toBeNull();
    expect(readTradeInfo({ ...completed, mode: 'SOMETHING' })).toBeNull();
  });

  it('prices one QORT in the coin', () => {
    const trade = readTradeInfo(completed)!;
    expect(tradePrice(trade)).toBe('0.003485');
    expect(coinOf(trade.blockchain)).toBe('LTC');
    expect(coinOf('PIRATECHAIN')).toBe('ARRR');
  });

  it('formats amounts without rounding them', () => {
    expect(formatAmount('1000.50000000')).toBe('1,000.5');
    expect(formatAmount('130.00099890')).toBe('130.0009989');
    expect(formatAmount('5.00000000')).toBe('5');
    expect(formatAmount('0.46150000')).toBe('0.4615');
  });
});

describe('chain lookups', () => {
  beforeEach(() => {
    resetChainCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps a confirmed transaction and asks again for a pending one', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('/done')
        ? reply(200, { type: 'PAYMENT', signature: 'done', blockHeight: 5 })
        : reply(200, { type: 'PAYMENT', signature: 'wait' })
    );
    vi.stubGlobal('fetch', fetchMock);
    await loadTransaction('done');
    await loadTransaction('done');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    try {
      await loadTransaction('wait');
      await loadTransaction('wait');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(21_000);
      await loadTransaction('wait');
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads an unknown signature as not found, and a failure as an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/gone') ? reply(404, { error: 311 }) : reply(503)
      )
    );
    await expect(loadTransaction('gone')).resolves.toBeNull();
    await expect(loadTransaction('busy')).rejects.toThrow();
  });

  it('reads an AT that is not a trade as no trade', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(400, { error: 1 }))
    );
    await expect(loadTrade(AT)).resolves.toBeNull();
  });
});

describe('buying checks', () => {
  const offer = readTradeInfo({
    qortalAtAddress: AT,
    qortalCreator: 'Qseller',
    qortAmount: '10.00000000',
    qortalPartnerReceivingAddress: '1111111111111111111111111',
    expectedForeignAmount: '0.03485000',
    mode: 'OFFERING',
    foreignBlockchain: 'LITECOIN',
    creationTimestamp: 1796731711687,
    creatorPresenceExpiry: Date.now() + 15 * 60 * 1000,
  })!;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('compares an offer with recent trades', () => {
    expect(pricePremium(offer, 0.0034)).toBeCloseTo(0.025, 3);
    expect(pricePremium(offer, 0.0025)).toBeCloseTo(0.394, 3);
    expect(pricePremium(offer, 0.004)).toBeLessThan(0);
    expect(pricePremium(offer, null)).toBeNull();
    expect(pricePremium({ ...offer, qortAmount: '0' }, 0.0034)).toBeNull();
  });

  it('reads the coin price from QORT per coin', async () => {
    resetChainCache();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/LITECOIN') ? reply(200, 40000000000) : reply(500)
      )
    );
    await expect(loadMarketPrice('LITECOIN')).resolves.toBeCloseTo(0.0025, 8);
    await expect(loadMarketPrice('DOGECOIN')).resolves.toBeNull();
  });

  it('says why an offer seen a moment ago is gone', () => {
    expect(tradeChange(offer, offer)).toBeNull();
    expect(tradeChange(offer, null)).toBe(
      "Torq couldn't find this trade any more."
    );
    expect(tradeChange(offer, { ...offer, mode: 'TRADING' })).toBe(
      'Someone else is buying this offer.'
    );
    expect(tradeChange(offer, { ...offer, mode: 'CANCELLED' })).toBe(
      'This offer has closed.'
    );
    expect(tradeChange(offer, { ...offer, foreignAmount: '0.05000000' })).toBe(
      'This offer has changed. Check it again.'
    );
    expect(tradeChange(offer, { ...offer, sellerOnlineUntil: null })).toBe(
      "The seller's trade bot is offline. Try again later."
    );
  });

  it("knows whether the seller's trade bot is online", () => {
    expect(isSellerOnline(offer)).toBe(true);
    expect(isSellerOnline({ ...offer, sellerOnlineUntil: null })).toBe(false);
    expect(
      isSellerOnline({ ...offer, sellerOnlineUntil: Date.now() - 1000 })
    ).toBe(false);
    expect(
      readTradeInfo({
        qortalAtAddress: AT,
        qortalCreator: 'Qseller',
        mode: 'OFFERING',
      })?.sellerOnlineUntil
    ).toBeNull();
  });

  it('says why a name seen for sale a moment ago is gone', () => {
    const forSale = { owner: 'Qseller', isForSale: true, salePrice: '5' };
    expect(nameSaleChange('Qseller', '5.00000000', forSale)).toBeNull();
    expect(nameSaleChange('Qseller', '5', null)).toBe(
      'This name has been sold.'
    );
    expect(
      nameSaleChange('Qseller', '5', { ...forSale, owner: 'Qbuyer' })
    ).toBe('This name has been sold.');
    expect(
      nameSaleChange('Qseller', '5', { ...forSale, isForSale: false })
    ).toBe('This name is no longer for sale.');
    expect(
      nameSaleChange('Qseller', '5', { ...forSale, salePrice: '50.00000000' })
    ).toBe('The price is now 50 QORT.');
  });
});

describe('describeTransaction, phase 3', () => {
  it('reads group transactions, naming who was invited or made admin', () => {
    expect(
      describeTransaction(
        tx({
          type: 'CREATE_GROUP',
          groupId: 1232,
          groupName: 'SW Pennsylvania',
        })
      )
    ).toEqual({
      kind: 'group',
      action: 'create',
      groupId: 1232,
      groupName: 'SW Pennsylvania',
      actor: 'Qcreator',
      subject: '',
    });
    expect(
      describeTransaction(tx({ type: 'JOIN_GROUP', groupId: 852 }))
    ).toMatchObject({ kind: 'group', action: 'join', groupId: 852 });
    expect(
      describeTransaction(
        tx({ type: 'GROUP_INVITE', groupId: 1033, invitee: 'Qinvitee' })
      )
    ).toMatchObject({ action: 'invite', subject: 'Qinvitee' });
    expect(
      describeTransaction(
        tx({ type: 'ADD_GROUP_ADMIN', groupId: 1144, member: 'Qmember' })
      )
    ).toMatchObject({ action: 'admin-add', subject: 'Qmember' });
    // Bans and kicks stay plain, without the person's name.
    expect(
      describeTransaction(tx({ type: 'GROUP_BAN', groupId: 1, offender: 'Qx' }))
    ).toEqual({ kind: 'other', type: 'GROUP_BAN', creator: 'Qcreator' });
  });

  it('reads an asset issue and an order from either side', () => {
    expect(
      describeTransaction(
        tx({
          type: 'ISSUE_ASSET',
          assetId: 96,
          assetName: 'ISK',
          quantity: '10000000000.00000000',
        })
      )
    ).toEqual({
      kind: 'asset-issue',
      assetId: 96,
      issuer: 'Qcreator',
      name: 'ISK',
      quantity: '10000000000.00000000',
    });
    const sell = tx({
      type: 'CREATE_ASSET_ORDER',
      signature: 'order1',
      haveAssetId: 28,
      wantAssetId: 0,
      amount: '3.00000000',
      price: '125.00000000',
      haveAssetName: 'GBQ',
      wantAssetName: 'QORT',
      amountAssetId: 28,
      amountAssetName: 'GBQ',
      pricePair: 'QORT/GBQ',
    });
    expect(describeTransaction(sell)).toEqual({
      kind: 'asset-order',
      orderId: 'order1',
      creator: 'Qcreator',
      side: 'sell',
      amount: '3.00000000',
      assetId: 28,
      assetName: 'GBQ',
      price: '125.00000000',
      priceUnit: 'QORT',
      otherAssetId: 0,
    });
    expect(
      describeTransaction({
        ...sell,
        haveAssetId: 0,
        wantAssetId: 28,
        haveAssetName: 'QORT',
        wantAssetName: 'GBQ',
      })
    ).toMatchObject({ side: 'buy', assetName: 'GBQ', priceUnit: 'QORT' });
  });

  it('reads a poll and a vote on it', () => {
    expect(
      describeTransaction(
        tx({
          type: 'CREATE_POLL',
          pollName: 'colour',
          pollOptions: [{ optionName: 'Red' }, { optionName: 'Green' }],
        })
      )
    ).toEqual({
      kind: 'poll',
      pollName: 'colour',
      actor: 'Qcreator',
      vote: null,
      options: ['Red', 'Green'],
    });
    expect(
      describeTransaction(
        tx({ type: 'VOTE_ON_POLL', pollName: 'colour', optionIndex: 1 })
      )
    ).toMatchObject({ kind: 'poll', vote: 1, options: [] });
  });

  it('reads a reward share', () => {
    expect(
      describeTransaction(
        tx({ type: 'REWARD_SHARE', recipient: 'Qnew', sharePercent: '0.00' })
      )
    ).toEqual({
      kind: 'reward-share',
      minter: 'Qcreator',
      recipient: 'Qnew',
      percent: '0.00',
    });
  });

  it('reads a QDN publish by its service number, and keeps private data private', () => {
    expect(
      describeTransaction(
        tx({
          type: 'ARBITRARY',
          service: 800,
          name: 'Ann',
          identifier: 'qtube_vid_x_metadata',
          method: 'PUT',
          size: 152432,
        })
      )
    ).toEqual({
      kind: 'publish',
      service: 'DOCUMENT',
      name: 'Ann',
      identifier: 'qtube_vid_x_metadata',
      method: 'PUT',
      size: 152432,
    });
    expect(
      describeTransaction(tx({ type: 'ARBITRARY', service: 1000, name: 'App' }))
    ).toMatchObject({ service: 'APP', identifier: 'default' });
    expect(
      describeTransaction(
        tx({ type: 'ARBITRARY', service: 1901, name: 'Ann', identifier: 'm' })
      )
    ).toEqual({ kind: 'private' });
    expect(
      describeTransaction(tx({ type: 'ARBITRARY', service: 120, name: 'Ann' }))
    ).toEqual({ kind: 'private' });
    expect(
      describeTransaction(tx({ type: 'ARBITRARY', service: 800 }))
    ).toEqual({ kind: 'other', type: 'ARBITRARY', creator: 'Qcreator' });
  });

  it('reads a Q-Fund AT as its crowdfund', () => {
    expect(
      describeTransaction(
        tx({
          type: 'DEPLOY_AT',
          aTAddress: AT,
          aTType: 'crowdfund',
          tags: 'q-fund',
          description: 'help-me-upgrade-my-laptop-for-',
        })
      )
    ).toEqual({
      kind: 'qfund',
      atAddress: AT,
      creator: 'Qcreator',
      slug: 'help-me-upgrade-my-laptop-for-',
    });
  });
});
