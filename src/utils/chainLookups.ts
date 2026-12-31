/**
 * Live state behind the chain cards that show more than their transaction:
 * a poll's results, an asset order's fill, a crowdfund's page, a block.
 * All from the reader's own node.
 */

import { chainCache, isQFundDeploy, remembered, type ChainTx } from './chainTx';

const POLL_TTL_MS = 60 * 1000;
const ORDER_TTL_MS = 60 * 1000;
const ACCOUNT_TTL_MS = 10 * 60 * 1000;
const METADATA_TTL_MS = 10 * 60 * 1000;
const NO_QFUND_TTL_MS = 10 * 60 * 1000;
/** How many crowdfunds can share the start of an identifier. */
const QFUND_CANDIDATES = 20;
const BLOCK_TRANSACTIONS_SHOWN = 100;

export async function getJson(url: string): Promise<unknown | null> {
  const response = await fetch(url);
  // Unknown, or not what was asked for: nothing to show.
  if (response.status >= 400 && response.status < 500) return null;
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return response.json();
}

export function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

// ---------------------------------------------------------------------------
// Polls

export interface PollState {
  pollName: string;
  description: string;
  owner: string;
  options: string[];
  /** Votes per option, in the options' order. */
  counts: number[];
  total: number;
  /** Each voter's public key and the option it chose. */
  votes: Record<string, number>;
}

const polls = chainCache<PollState | null>();

export function readPollState(poll: unknown, votes: unknown): PollState | null {
  const info = record(poll);
  if (!info || typeof info.pollName !== 'string') return null;
  const options = (Array.isArray(info.pollOptions) ? info.pollOptions : []).map(
    (option) => String(record(option)?.optionName ?? option ?? '')
  );
  const tally = record(votes);
  const byName = new Map<string, number>();
  for (const row of Array.isArray(tally?.voteCounts) ? tally.voteCounts : []) {
    const count = record(row);
    if (count)
      byName.set(String(count.optionName), Number(count.voteCount) || 0);
  }
  const counts = options.map((option) => byName.get(option) ?? 0);
  const voters: Record<string, number> = {};
  for (const row of Array.isArray(tally?.votes) ? tally.votes : []) {
    const vote = record(row);
    const key =
      typeof vote?.voterPublicKey === 'string' ? vote.voterPublicKey : '';
    if (key) voters[key] = Number(vote?.optionIndex);
  }
  return {
    pollName: info.pollName,
    description: String(info.description || ''),
    owner: String(info.owner || ''),
    options,
    counts,
    total: Number(tally?.totalVotes) || counts.reduce((a, b) => a + b, 0),
    votes: voters,
  };
}

export function loadPoll(
  pollName: string,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<PollState | null> {
  if (fresh) polls.delete(pollName);
  const path = encodeURIComponent(pollName);
  return remembered(
    polls,
    pollName,
    async () => {
      const [poll, votes] = await Promise.all([
        getJson(`/polls/${path}`),
        getJson(`/polls/votes/${path}`),
      ]);
      return readPollState(poll, votes);
    },
    () => POLL_TTL_MS
  );
}

/** Hub's rating poll for an app or a website. */
export function parseRatingPoll(
  pollName: string
): { service: 'APP' | 'WEBSITE'; name: string } | null {
  const match = /^app-library-(APP|WEBSITE)-rating-(.+)$/.exec(pollName);
  return match
    ? { service: match[1] as 'APP' | 'WEBSITE', name: match[2] }
    : null;
}

/** The stars a rating option gives: "4", or the creator's "initialValue-5". */
export function ratingStars(option: string | undefined): number | null {
  const stars = Number(String(option ?? '').replace(/^initialValue-/, ''));
  return Number.isInteger(stars) && stars >= 1 && stars <= 5 ? stars : null;
}

/** The average of a rating poll, counting the creator's own rating once. */
export function ratingAverage(
  poll: PollState
): { average: number; count: number } | null {
  let sum = 0;
  let count = 0;
  poll.options.forEach((option, index) => {
    const stars = ratingStars(option);
    if (stars === null) return;
    const votes = option.startsWith('initialValue-') ? 1 : poll.counts[index];
    sum += stars * votes;
    count += votes;
  });
  return count ? { average: sum / count, count } : null;
}

// ---------------------------------------------------------------------------
// Asset orders

export interface AssetOrderState {
  amount: string;
  fulfilled: string;
  isClosed: boolean;
  isFulfilled: boolean;
}

const orders = chainCache<AssetOrderState | null>();

export function loadAssetOrder(
  orderId: string
): Promise<AssetOrderState | null> {
  return remembered(
    orders,
    orderId,
    async () => {
      const order = record(await getJson(`/assets/order/${orderId}`));
      if (!order) return null;
      return {
        amount: String(order.amount ?? ''),
        fulfilled: String(order.fulfilled ?? '0'),
        isClosed: Boolean(order.isClosed),
        isFulfilled: Boolean(order.isFulfilled),
      };
    },
    (order) => (order?.isClosed ? Infinity : ORDER_TTL_MS)
  );
}

// ---------------------------------------------------------------------------
// Accounts

export interface AccountInfo {
  level: number;
  blocksMinted: number;
}

const accounts = chainCache<AccountInfo | null>();

export function loadAccountInfo(address: string): Promise<AccountInfo | null> {
  return remembered(
    accounts,
    address,
    async () => {
      const account = record(await getJson(`/addresses/${address}`));
      if (!account) return null;
      return {
        level: Number(account.level) || 0,
        blocksMinted:
          (Number(account.blocksMinted) || 0) +
          (Number(account.blocksMintedAdjustment) || 0) -
          (Number(account.blocksMintedPenalty) || 0),
      };
    },
    () => ACCOUNT_TTL_MS
  );
}

// ---------------------------------------------------------------------------
// QDN

export interface QdnMetadata {
  title: string;
  description: string;
}

const metadata = chainCache<QdnMetadata | null>();

export function loadQdnMetadata(
  service: string,
  name: string,
  identifier: string
): Promise<QdnMetadata | null> {
  const path = [service, name, identifier].map(encodeURIComponent).join('/');
  return remembered(
    metadata,
    path,
    async () => {
      const meta = record(await getJson(`/arbitrary/metadata/${path}`));
      const title = String(meta?.title || '').trim();
      const description = String(meta?.description || '').trim();
      return title || description ? { title, description } : null;
    },
    () => METADATA_TTL_MS
  );
}

export interface QFundPage {
  name: string;
  identifier: string;
}

const qfundPages = chainCache<QFundPage | null>();

async function findDeploy(atAddress: string): Promise<ChainTx | null> {
  const rows = await getJson(
    `/transactions/search?txType=DEPLOY_AT&address=${atAddress}&confirmationStatus=BOTH&limit=1`
  );
  const tx = Array.isArray(rows) ? record(rows[0]) : null;
  return tx && tx.aTAddress === atAddress ? (tx as ChainTx) : null;
}

/**
 * The Q-Fund page an AT belongs to. Q-Fund names the page after the
 * deploy's description, and the page names its AT.
 */
export function loadQFundPage(
  atAddress: string,
  deploy?: ChainTx | null
): Promise<QFundPage | null> {
  return remembered(
    qfundPages,
    atAddress,
    async () => {
      const tx = deploy ?? (await findDeploy(atAddress));
      if (!tx || !isQFundDeploy(tx) || !tx.description) return null;
      const prefix = `q-fund_crowdfund_${String(tx.description)}`;
      const rows = await getJson(
        `/arbitrary/resources/search?service=DOCUMENT&identifier=${encodeURIComponent(prefix)}&prefix=true&limit=${QFUND_CANDIDATES}`
      );
      for (const row of Array.isArray(rows) ? rows : []) {
        const found = record(row);
        const name = String(found?.name || '');
        const identifier = String(found?.identifier || '');
        if (!name || !identifier) continue;
        const page = record(
          await getJson(
            `/arbitrary/DOCUMENT/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
          ).catch(() => null)
        );
        if (record(page?.deployedAT)?.aTAddress === atAddress) {
          return { name, identifier };
        }
      }
      return null;
    },
    (page) => (page ? Infinity : NO_QFUND_TTL_MS)
  );
}

// ---------------------------------------------------------------------------
// Blocks

export interface BlockInfo {
  height: number;
  signature: string;
  timestamp: number;
  /** The account the minting key belongs to. */
  minter: string;
  minterLevel: number;
  transactions: number;
  atRuns: number;
  fees: string;
  onlineAccounts: number;
}

const blocks = chainCache<BlockInfo | null>();
const blockTransactions = chainCache<ChainTx[]>();

export function readBlockInfo(value: unknown): BlockInfo | null {
  const block = record(value);
  const height = Number(block?.height);
  if (!block || !Number.isSafeInteger(height) || height < 1) return null;
  return {
    height,
    signature: String(block.signature || ''),
    timestamp: Number(block.timestamp) || 0,
    minter: String(block.minterAddress || ''),
    minterLevel: Number(block.minterLevel) || 0,
    transactions: Number(block.transactionCount) || 0,
    atRuns: Number(block.atCount) || 0,
    fees: String(block.totalFees ?? '0'),
    onlineAccounts: Number(block.onlineAccountsCount) || 0,
  };
}

/** A block by its height or its signature. */
export function loadBlock(ref: string): Promise<BlockInfo | null> {
  return remembered(
    blocks,
    ref,
    async () =>
      readBlockInfo(
        await getJson(
          /^\d+$/.test(ref)
            ? `/blocks/byheight/${ref}`
            : `/blocks/signature/${ref}`
        )
      ),
    // The newest blocks can still be swapped for others.
    (block) => (block ? 10 * 60 * 1000 : 30 * 1000)
  );
}

export function loadBlockTransactions(signature: string): Promise<ChainTx[]> {
  return remembered(
    blockTransactions,
    signature,
    async () => {
      const rows = await getJson(
        `/transactions/block/${signature}?limit=${BLOCK_TRANSACTIONS_SHOWN}`
      );
      return (Array.isArray(rows) ? rows : []).filter(
        (row): row is ChainTx =>
          Boolean(record(row)) && typeof record(row)?.type === 'string'
      );
    },
    () => 10 * 60 * 1000
  );
}
