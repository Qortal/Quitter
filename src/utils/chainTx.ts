/**
 * Reading transactions and trades off the Qortal chain for chain cards, and
 * what each one shows as. Everything here comes from the reader's own node,
 * never from the post, so a card can't claim what the chain doesn't say.
 */

import { isAtAddress } from './chainLinks';
import { isPrivateQdnService, qdnServiceName } from './qdnServices';

export interface ChainTx {
  type: string;
  signature: string;
  timestamp?: number;
  fee?: string;
  /** Missing while the transaction waits for a block. */
  blockHeight?: number;
  creatorAddress?: string;
  recipient?: string;
  amount?: string;
  assetId?: number;
  assetName?: string;
  name?: string;
  newName?: string;
  seller?: string;
  /** An AT's own payout. */
  atAddress?: string;
  /** The AT a DEPLOY_AT made. */
  aTAddress?: string;
  aTType?: string;
  tags?: string;
  payments?: { recipient?: string; amount?: string; assetId?: number }[];
  [key: string]: unknown;
}

export type TradeMode =
  | 'OFFERING'
  | 'TRADING'
  | 'REDEEMED'
  | 'REFUNDED'
  | 'CANCELLED';

export interface TradeInfo {
  atAddress: string;
  mode: TradeMode;
  qortAmount: string;
  foreignAmount: string;
  /** As the node names it, such as LITECOIN. */
  blockchain: string;
  /** The seller's account. */
  seller: string;
  /** The buyer's account, once someone has taken the offer. */
  buyer: string | null;
  created: number;
  /**
   * Until when the seller's trade bot has said it is online, or null when
   * it hasn't lately. Only an online bot can finish a trade.
   */
  sellerOnlineUntil: number | null;
}

export interface ChainPayment {
  recipient: string;
  amount: string;
  /** QORT, or the asset's name. */
  asset: string;
}

export type ChainEmbed =
  | {
      kind: 'trade';
      atAddress: string;
      /** What to show when the AT turns out not to be a trade. */
      fallback: ChainEmbed;
    }
  | { kind: 'name-register'; name: string; owner: string }
  | {
      kind: 'name-buy';
      name: string;
      buyer: string;
      seller: string;
      amount: string;
    }
  | { kind: 'name-sell'; name: string; seller: string; amount: string }
  | { kind: 'name-unlist'; name: string; owner: string }
  | { kind: 'name-update'; name: string; newName: string; owner: string }
  | { kind: 'payment'; sender: string; payments: ChainPayment[] }
  | {
      kind: 'group';
      action: GroupAction;
      /** Missing on a group's creation until its block is in. */
      groupId: number | null;
      groupName: string;
      /** Who did it: the creator, the member, the admin who invited. */
      actor: string;
      /** Who it was done to: the person invited, or made an admin. */
      subject: string;
    }
  | {
      kind: 'asset-issue';
      /** Missing until the block is in. */
      assetId: number | null;
      issuer: string;
      name: string;
      quantity: string;
    }
  | {
      kind: 'asset-order';
      orderId: string;
      creator: string;
      side: 'sell' | 'buy';
      amount: string;
      assetId: number;
      assetName: string;
      /** Per one of the asset, in `priceUnit`. */
      price: string;
      priceUnit: string;
      /** The other side's asset, when it isn't QORT. */
      otherAssetId: number;
    }
  | {
      kind: 'poll';
      pollName: string;
      actor: string;
      /** The option voted for, or null for the poll's creation. */
      vote: number | null;
      /** The options as the creation named them. */
      options: string[];
    }
  | {
      kind: 'reward-share';
      minter: string;
      recipient: string;
      /** Negative when the share is taken away. */
      percent: string;
    }
  | {
      kind: 'publish';
      service: string;
      name: string;
      identifier: string;
      /** PUT or PATCH. */
      method: string;
      size: number;
    }
  | {
      kind: 'qfund';
      atAddress: string;
      creator: string;
      /** The start of the crowdfund's QDN identifier. */
      slug: string;
    }
  /** A chat or a message: never shown. */
  | { kind: 'private' }
  | { kind: 'other'; type: string; creator: string };

export type GroupAction =
  | 'create'
  | 'update'
  | 'join'
  | 'leave'
  | 'invite'
  | 'admin-add'
  | 'admin-remove';

/** The account a trade has before anyone takes it. */
const NO_ACCOUNT = /^1+$/;

const FINAL_TRADE_MODES = new Set<TradeMode>([
  'REDEEMED',
  'REFUNDED',
  'CANCELLED',
]);

const PENDING_TX_TTL_MS = 20 * 1000;
const MISSING_TX_TTL_MS = 20 * 1000;
const LIVE_TRADE_TTL_MS = 30 * 1000;
const NOT_A_TRADE_TTL_MS = 10 * 60 * 1000;
const NAME_STATE_TTL_MS = 30 * 1000;
const PRIMARY_NAME_TTL_MS = 10 * 60 * 1000;
/** A node can take a minute to work the price out: ask seldom. */
const MARKET_PRICE_TTL_MS = 30 * 60 * 1000;
const NO_MARKET_PRICE_TTL_MS = 5 * 60 * 1000;

/** How far above recent trades an offer's price gets a warning. */
export const HIGH_PRICE_PREMIUM = 0.15;
/** ...and a red one. */
export const VERY_HIGH_PRICE_PREMIUM = 0.5;

type Entry<T> = { expires: number; value: Promise<T> };

const allCaches: Map<string, Entry<unknown>>[] = [];

/** A cache that resetChainCache and forgetChainLookups also clear. */
export function chainCache<T>(): Map<string, Entry<T>> {
  const cache = new Map<string, Entry<T>>();
  allCaches.push(cache as Map<string, Entry<unknown>>);
  return cache;
}

const transactions = chainCache<ChainTx | null>();
const trades = chainCache<TradeInfo | null>();
const nameStates = chainCache<NameState | null>();
const primaryNames = chainCache<string>();
const marketPrices = chainCache<number | null>();

/**
 * One request per key at a time. `ttlOf` says how long the answer holds:
 * Infinity for what the chain can no longer change. A failed request is
 * forgotten, so the next look asks again.
 */
export function remembered<T>(
  cache: Map<string, Entry<T>>,
  key: string,
  load: () => Promise<T>,
  ttlOf: (value: T) => number
): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = load();
  const entry: Entry<T> = { expires: Infinity, value };
  cache.set(key, entry);
  value.then(
    (result) => {
      if (cache.get(key) === entry) entry.expires = Date.now() + ttlOf(result);
    },
    () => {
      if (cache.get(key) === entry) cache.delete(key);
    }
  );
  return value;
}

export function resetChainCache() {
  for (const cache of allCaches) cache.clear();
}

/** Ask again on the next look, as after Try again. */
export function forgetChainLookups(key: string) {
  for (const cache of allCaches) cache.delete(key);
}

/** The transaction, or null when the node doesn't know it (yet). */
export function loadTransaction(signature: string): Promise<ChainTx | null> {
  return remembered(
    transactions,
    signature,
    async () => {
      const response = await fetch(`/transactions/signature/${signature}`);
      if (response.status === 404) return null;
      if (!response.ok)
        throw new Error(`Transaction lookup ${response.status}`);
      const tx = (await response.json()) as ChainTx;
      return tx && typeof tx.type === 'string' ? tx : null;
    },
    (tx) =>
      !tx
        ? MISSING_TX_TTL_MS
        : typeof tx.blockHeight === 'number'
          ? Infinity
          : PENDING_TX_TTL_MS
  );
}

function readAccount(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && !NO_ACCOUNT.test(text) ? text : null;
}

export function readTradeInfo(data: unknown): TradeInfo | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as Record<string, unknown>;
  const mode = String(raw.mode || '') as TradeMode;
  const atAddress = String(raw.qortalAtAddress || '');
  const seller = readAccount(raw.qortalCreator);
  if (
    !atAddress ||
    !seller ||
    !['OFFERING', 'TRADING', 'REDEEMED', 'REFUNDED', 'CANCELLED'].includes(mode)
  ) {
    return null;
  }
  return {
    atAddress,
    mode,
    qortAmount: String(raw.qortAmount ?? ''),
    foreignAmount: String(
      raw.expectedForeignAmount ?? raw.expectedBitcoin ?? ''
    ),
    blockchain: String(raw.foreignBlockchain || ''),
    seller,
    // qortalPartnerAddress is the buyer's trade key, not their account.
    buyer: readAccount(raw.qortalPartnerReceivingAddress),
    created: Number(raw.creationTimestamp) || 0,
    sellerOnlineUntil: Number(raw.creatorPresenceExpiry) || null,
  };
}

/**
 * Whether the seller's trade bot is online to finish a trade. Buying from
 * an offline one locks the buyer's coins until the trade times out.
 */
export function isSellerOnline(trade: TradeInfo, now = Date.now()): boolean {
  return trade.sellerOnlineUntil !== null && trade.sellerOnlineUntil > now;
}

/** The cross-chain trade an AT runs, or null when it runs none. */
export function loadTrade(
  atAddress: string,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<TradeInfo | null> {
  if (fresh) trades.delete(atAddress);
  return remembered(
    trades,
    atAddress,
    async () => {
      const response = await fetch(`/crosschain/trade/${atAddress}`);
      // An unknown address, or an AT that isn't a trade.
      if (response.status >= 400 && response.status < 500) return null;
      if (!response.ok) throw new Error(`Trade lookup ${response.status}`);
      return readTradeInfo(await response.json());
    },
    (trade) =>
      !trade
        ? NOT_A_TRADE_TTL_MS
        : FINAL_TRADE_MODES.has(trade.mode)
          ? Infinity
          : LIVE_TRADE_TTL_MS
  );
}

export interface NameState {
  owner: string;
  isForSale: boolean;
  salePrice: string;
}

/** Who holds a name now, and whether it is for sale. */
export function loadNameState(
  name: string,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<NameState | null> {
  if (fresh) nameStates.delete(name.toLowerCase());
  return remembered(
    nameStates,
    name.toLowerCase(),
    async () => {
      const response = await fetch(`/names/${encodeURIComponent(name)}`);
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Name lookup ${response.status}`);
      const data = (await response.json()) as Record<string, unknown>;
      if (!data?.owner) return null;
      return {
        owner: String(data.owner),
        isForSale: data.isForSale === true,
        salePrice: String(data.salePrice ?? ''),
      };
    },
    () => NAME_STATE_TTL_MS
  );
}

/** The account's primary name, or '' when it has none. */
export function loadPrimaryName(address: string): Promise<string> {
  if (!address) return Promise.resolve('');
  return remembered(
    primaryNames,
    address,
    async () => {
      try {
        const response = await fetch(
          `/names/primary/${encodeURIComponent(address)}`
        );
        if (!response.ok) return '';
        const data = (await response.json()) as { name?: unknown };
        return typeof data?.name === 'string' ? data.name : '';
      } catch {
        return '';
      }
    },
    () => PRIMARY_NAME_TTL_MS
  );
}

/**
 * What one QORT has cost in the coin over recent completed trades, or null
 * when the node can't say. The node gives QORT per coin, in 1e-8 units.
 */
export function loadMarketPrice(blockchain: string): Promise<number | null> {
  return remembered(
    marketPrices,
    blockchain.toUpperCase(),
    async () => {
      try {
        const response = await fetch(
          `/crosschain/price/${encodeURIComponent(blockchain)}`
        );
        if (!response.ok) return null;
        const qortPerCoin = Number(await response.json()) / 1e8;
        return Number.isFinite(qortPerCoin) && qortPerCoin > 0
          ? 1 / qortPerCoin
          : null;
      } catch {
        return null;
      }
    },
    (price) => (price ? MARKET_PRICE_TTL_MS : NO_MARKET_PRICE_TTL_MS)
  );
}

/** How much more than recent trades the offer asks per QORT: 0.2 is 20%. */
export function pricePremium(
  trade: TradeInfo,
  marketPrice: number | null
): number | null {
  const qort = Number(trade.qortAmount);
  const foreign = Number(trade.foreignAmount);
  if (!marketPrice || !(qort > 0) || !(foreign >= 0)) return null;
  return foreign / qort / marketPrice - 1;
}

/** Why an offer seen a moment ago can't be bought now, or null if it can. */
export function tradeChange(
  shown: TradeInfo,
  now: TradeInfo | null
): string | null {
  if (!now) return "Torq couldn't find this trade any more.";
  if (now.mode === 'TRADING') return 'Someone else is buying this offer.';
  if (now.mode !== 'OFFERING') return 'This offer has closed.';
  if (
    formatAmount(now.qortAmount) !== formatAmount(shown.qortAmount) ||
    formatAmount(now.foreignAmount) !== formatAmount(shown.foreignAmount)
  ) {
    return 'This offer has changed. Check it again.';
  }
  if (!isSellerOnline(now)) {
    return "The seller's trade bot is offline. Try again later.";
  }
  return null;
}

/** Why a name seen for sale a moment ago can't be bought now, or null. */
export function nameSaleChange(
  seller: string,
  shownPrice: string,
  now: NameState | null
): string | null {
  if (!now || now.owner !== seller) return 'This name has been sold.';
  if (!now.isForSale) return 'This name is no longer for sale.';
  if (formatAmount(now.salePrice) !== formatAmount(shownPrice)) {
    return `The price is now ${formatAmount(now.salePrice)} QORT.`;
  }
  return null;
}

function isTradeAt(tx: ChainTx): boolean {
  const kind = `${tx.aTType || ''} ${tx.tags || ''}`;
  return /\bACCT\b/i.test(kind);
}

/** A Q-Fund crowdfund's AT. */
export function isQFundDeploy(tx: ChainTx): boolean {
  return /\bq-fund\b/i.test(String(tx.tags || '')) || tx.aTType === 'crowdfund';
}

function readGroupId(value: unknown): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const GROUP_ACTIONS: Record<string, GroupAction> = {
  CREATE_GROUP: 'create',
  UPDATE_GROUP: 'update',
  JOIN_GROUP: 'join',
  LEAVE_GROUP: 'leave',
  GROUP_INVITE: 'invite',
  ADD_GROUP_ADMIN: 'admin-add',
  REMOVE_GROUP_ADMIN: 'admin-remove',
};

function describeGroup(tx: ChainTx, other: ChainEmbed): ChainEmbed {
  const action = GROUP_ACTIONS[tx.type];
  const groupId = readGroupId(tx.groupId);
  const groupName = String(tx.groupName || '');
  if (!groupId && !groupName) return other;
  return {
    kind: 'group',
    action,
    groupId,
    groupName,
    actor: String(tx.creatorAddress || ''),
    subject: String(tx.invitee || tx.member || ''),
  };
}

function describeAssetOrder(tx: ChainTx, other: ChainEmbed): ChainEmbed {
  const have = Number(tx.haveAssetId);
  const want = Number(tx.wantAssetId);
  const amountAssetId = Number(tx.amountAssetId ?? have);
  if (![have, want, amountAssetId].every(Number.isSafeInteger)) return other;
  const selling = amountAssetId === have;
  const otherAssetId = selling ? want : have;
  // The pair reads price-unit/asset: "QORT/GBQ" is QORT per GBQ.
  const pair = String(tx.pricePair || '').split('/');
  const otherName = selling ? tx.wantAssetName : tx.haveAssetName;
  return {
    kind: 'asset-order',
    orderId: tx.signature,
    creator: String(tx.creatorAddress || ''),
    side: selling ? 'sell' : 'buy',
    amount: String(tx.amount ?? ''),
    assetId: amountAssetId,
    assetName: assetLabel(amountAssetId, tx.amountAssetName),
    price: String(tx.price ?? ''),
    priceUnit: pair[0] || assetLabel(otherAssetId, otherName),
    otherAssetId,
  };
}

function describePublish(tx: ChainTx, other: ChainEmbed): ChainEmbed {
  const service = qdnServiceName(tx.service);
  const name = String(tx.name || '');
  if (!service || !name) return other;
  if (isPrivateQdnService(service)) return { kind: 'private' };
  return {
    kind: 'publish',
    service,
    name,
    identifier: String(tx.identifier || 'default'),
    method: String(tx.method || 'PUT'),
    size: Number(tx.size) || 0,
  };
}

function assetLabel(assetId: unknown, assetName?: unknown): string {
  const id = Number(assetId) || 0;
  if (id === 0) return 'QORT';
  return typeof assetName === 'string' && assetName.trim()
    ? assetName.trim()
    : `Asset #${id}`;
}

/** What a transaction shows as. */
export function describeTransaction(tx: ChainTx): ChainEmbed {
  const creator = String(tx.creatorAddress || '');
  const other: ChainEmbed = { kind: 'other', type: tx.type, creator };
  const name = String(tx.name || '');
  switch (tx.type) {
    case 'DEPLOY_AT':
      if (tx.aTAddress && isTradeAt(tx)) {
        return { kind: 'trade', atAddress: tx.aTAddress, fallback: other };
      }
      if (tx.aTAddress && isQFundDeploy(tx)) {
        return {
          kind: 'qfund',
          atAddress: tx.aTAddress,
          creator,
          slug: String(tx.description || ''),
        };
      }
      return other;
    case 'AT':
      return tx.atAddress
        ? { kind: 'trade', atAddress: tx.atAddress, fallback: other }
        : other;
    case 'MESSAGE':
      // A trade's messages go to its AT. Any other message is private.
      return tx.recipient && isAtAddress(tx.recipient)
        ? {
            kind: 'trade',
            atAddress: tx.recipient,
            fallback: { kind: 'private' },
          }
        : { kind: 'private' };
    case 'CHAT':
      return { kind: 'private' };
    case 'REGISTER_NAME':
      return name ? { kind: 'name-register', name, owner: creator } : other;
    case 'BUY_NAME':
      return name
        ? {
            kind: 'name-buy',
            name,
            buyer: creator,
            seller: String(tx.seller || ''),
            amount: String(tx.amount ?? ''),
          }
        : other;
    case 'SELL_NAME':
      return name
        ? {
            kind: 'name-sell',
            name,
            seller: creator,
            amount: String(tx.amount ?? ''),
          }
        : other;
    case 'CANCEL_SELL_NAME':
      return name ? { kind: 'name-unlist', name, owner: creator } : other;
    case 'UPDATE_NAME':
      return name
        ? {
            kind: 'name-update',
            name,
            newName: String(tx.newName || ''),
            owner: creator,
          }
        : other;
    case 'PAYMENT':
    case 'TRANSFER_ASSET':
      return tx.recipient
        ? {
            kind: 'payment',
            sender: creator,
            payments: [
              {
                recipient: tx.recipient,
                amount: String(tx.amount ?? ''),
                asset: assetLabel(tx.assetId, tx.assetName),
              },
            ],
          }
        : other;
    case 'MULTI_PAYMENT': {
      const payments = (Array.isArray(tx.payments) ? tx.payments : [])
        .filter((payment) => payment?.recipient)
        .map((payment) => ({
          recipient: String(payment.recipient),
          amount: String(payment.amount ?? ''),
          asset: assetLabel(payment.assetId),
        }));
      return payments.length
        ? { kind: 'payment', sender: creator, payments }
        : other;
    }
    case 'CREATE_GROUP':
    case 'UPDATE_GROUP':
    case 'JOIN_GROUP':
    case 'LEAVE_GROUP':
    case 'GROUP_INVITE':
    case 'ADD_GROUP_ADMIN':
    case 'REMOVE_GROUP_ADMIN':
      return describeGroup(tx, other);
    case 'ISSUE_ASSET':
      return tx.assetName
        ? {
            kind: 'asset-issue',
            assetId: readGroupId(tx.assetId),
            issuer: creator,
            name: String(tx.assetName),
            quantity: String(tx.quantity ?? ''),
          }
        : other;
    case 'CREATE_ASSET_ORDER':
      return describeAssetOrder(tx, other);
    case 'CREATE_POLL':
    case 'VOTE_ON_POLL': {
      const pollName = String(tx.pollName || '');
      if (!pollName) return other;
      const vote = Number(tx.optionIndex);
      return {
        kind: 'poll',
        pollName,
        actor: creator,
        vote:
          tx.type === 'VOTE_ON_POLL' && Number.isSafeInteger(vote)
            ? vote
            : null,
        options: (Array.isArray(tx.pollOptions) ? tx.pollOptions : []).map(
          (option: { optionName?: unknown } | unknown) =>
            String((option as { optionName?: unknown })?.optionName ?? '')
        ),
      };
    }
    case 'REWARD_SHARE':
      return tx.recipient
        ? {
            kind: 'reward-share',
            minter: creator,
            recipient: tx.recipient,
            percent: String(tx.sharePercent ?? ''),
          }
        : other;
    case 'ARBITRARY':
      return describePublish(tx, other);
    default:
      return other;
  }
}

const TYPE_LABELS: Record<string, string> = {
  GENESIS: 'Genesis',
  PAYMENT: 'Payment',
  REGISTER_NAME: 'Name registered',
  UPDATE_NAME: 'Name updated',
  SELL_NAME: 'Name for sale',
  CANCEL_SELL_NAME: 'Name off sale',
  BUY_NAME: 'Name bought',
  CREATE_POLL: 'Poll created',
  VOTE_ON_POLL: 'Poll vote',
  ARBITRARY: 'QDN publish',
  ISSUE_ASSET: 'Asset issued',
  TRANSFER_ASSET: 'Asset sent',
  CREATE_ASSET_ORDER: 'Asset order',
  CANCEL_ASSET_ORDER: 'Asset order cancelled',
  MULTI_PAYMENT: 'Payment',
  DEPLOY_AT: 'AT deployed',
  MESSAGE: 'Message',
  CHAT: 'Chat message',
  PUBLICIZE: 'Publicize',
  AIRDROP: 'Airdrop',
  AT: 'AT payment',
  CREATE_GROUP: 'Group created',
  UPDATE_GROUP: 'Group updated',
  ADD_GROUP_ADMIN: 'Group admin added',
  REMOVE_GROUP_ADMIN: 'Group admin removed',
  GROUP_BAN: 'Group ban',
  CANCEL_GROUP_BAN: 'Group ban lifted',
  GROUP_KICK: 'Group kick',
  GROUP_INVITE: 'Group invitation',
  CANCEL_GROUP_INVITE: 'Group invitation withdrawn',
  JOIN_GROUP: 'Joined a group',
  LEAVE_GROUP: 'Left a group',
  GROUP_APPROVAL: 'Group approval',
  SET_GROUP: 'Default group set',
  UPDATE_ASSET: 'Asset updated',
  ACCOUNT_FLAGS: 'Account flags',
  ENABLE_FORGING: 'Minting enabled',
  REWARD_SHARE: 'Reward share',
  ACCOUNT_LEVEL: 'Account level',
  TRANSFER_PRIVS: 'Account privileges moved',
  PRESENCE: 'Presence',
};

export function transactionTypeLabel(type: string): string {
  const known = TYPE_LABELS[type];
  if (known) return known;
  const words = String(type || 'Transaction')
    .toLowerCase()
    .replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const COINS: Record<string, string> = {
  BITCOIN: 'BTC',
  LITECOIN: 'LTC',
  DOGECOIN: 'DOGE',
  DIGIBYTE: 'DGB',
  RAVENCOIN: 'RVN',
  PIRATECHAIN: 'ARRR',
};

export function coinOf(blockchain: string): string {
  return COINS[blockchain.toUpperCase()] || blockchain;
}

const TRADE_STATES: Record<TradeMode, string> = {
  OFFERING: 'Open offer',
  TRADING: 'In progress',
  REDEEMED: 'Completed',
  REFUNDED: 'Refunded',
  CANCELLED: 'Cancelled',
};

export function tradeStateLabel(mode: TradeMode): string {
  return TRADE_STATES[mode];
}

/**
 * An amount as the chain gives it, without its trailing zeros, with
 * thousands marked: "1000.50000000" is "1,000.5". Nothing is rounded.
 */
export function formatAmount(value: unknown): string {
  const text = String(value ?? '').trim();
  const match = text.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!match) return text;
  const whole = match[2]
    .replace(/^0+(?=\d)/, '')
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = (match[3] || '').replace(/0+$/, '');
  return `${match[1]}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** What one QORT cost in the trade's coin, to 8 decimal places. */
export function tradePrice(trade: TradeInfo): string {
  const qort = Number(trade.qortAmount);
  const foreign = Number(trade.foreignAmount);
  if (!(qort > 0) || !(foreign >= 0)) return '';
  return formatAmount((foreign / qort).toFixed(8));
}

export function shortAddress(address: string): string {
  return address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}
