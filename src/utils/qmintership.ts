/**
 * What Q-Mintership shows, read from the chain and QDN as Q-Mintership 4.0
 * reads it, for its cards in Torq (read-only).
 *
 * - Nominations are JSON records `qmp-nomination-<nominee>` published by a
 *   MINTER member at level 5+ or a Minter Admin; support is
 *   `qmp-support-<nominee>`; community votes are `qmp-vote-<nominee>-<yes|no>-<id>`;
 *   comments are `qmp-comment-<key>-<id>`. A record counts only when its
 *   publisher may publish it at the time of reading.
 * - Decisions are MINTER (group 694) transactions waiting for the Minter
 *   Admins: an invite (a nomination's first approval), a removal, a ban, an
 *   admin change. Each admin's latest GROUP_APPROVAL counts; enough
 *   approvals apply it, as many rejections end it, otherwise it expires
 *   after MINTER's window (10,080 blocks).
 * - A nomination with no admin signature waits on the open list for one
 *   window, then lapses.
 */
import { chainCache, loadPrimaryName, remembered } from './chainTx';
import {
  getJson,
  loadAccountInfo,
  loadPoll,
  record,
  type PollState,
} from './chainLookups';
import { isAccountAddress } from './qmintershipLinks';

export const MINTER_GROUP_ID = 694;
/** MINTER's owner: it counts as an admin row, but no one can sign for it. */
const NULL_OWNER = 'QdSnUy6sUiEnaN87dWmE92g1uQjrvPgrWG';
const WINDOW_BLOCKS = 10_080;
const FALLBACK_MS_PER_BLOCK = 72_900;
const TIMING_SAMPLE_BLOCKS = 1000;
/** Records carry their publisher's clock: a few minutes either way. */
const SLACK_MS = 10 * 60_000;
const NOMINATOR_MIN_LEVEL = 5;
const LIVE_TTL_MS = 60_000;
const SLOW_TTL_MS = 5 * 60_000;
/** How many nominations the board looks at closely. */
const BOARD_CANDIDATES = 12;
const RECENT_SHOWN = 3;

const str = (value: unknown) => (typeof value === 'string' ? value : '');
const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const records = (value: unknown) =>
  list(value)
    .map(record)
    .filter((row): row is Record<string, unknown> => row !== null);

// ---------------------------------------------------------------------------
// The chain's clock

export interface ChainNow {
  height: number;
  timestamp: number;
  msPerBlock: number;
}

const nows = chainCache<ChainNow>();

/** The tip, and the block time measured over the last 1,000 blocks. */
export function loadChainNow(): Promise<ChainNow> {
  return remembered(
    nows,
    'qmp:now',
    async () => {
      const tip = record(await getJson('/blocks/last'));
      const height = num(tip?.height);
      const timestamp = num(tip?.timestamp);
      if (!height) throw new Error('No chain tip');
      let msPerBlock = FALLBACK_MS_PER_BLOCK;
      try {
        const from = Math.max(1, height - TIMING_SAMPLE_BLOCKS);
        const old = record(await getJson(`/blocks/byheight/${from}`));
        const measured = (timestamp - num(old?.timestamp)) / (height - from);
        if (Number.isFinite(measured) && measured > 0) msPerBlock = measured;
      } catch {
        // The fallback stands.
      }
      return { height, timestamp, msPerBlock };
    },
    () => LIVE_TTL_MS
  );
}

/** "4 days left", "5 hours left": how long until `endsAt`. */
export function timeLeft(endsAt: number | null, now = Date.now()): string {
  if (!endsAt) return '';
  const ms = endsAt - now;
  if (ms <= 0) return 'Ending now';
  const hours = ms / 3_600_000;
  if (hours < 1) return 'Less than an hour left';
  if (hours < 48) {
    const whole = Math.floor(hours);
    return `${whole} ${whole === 1 ? 'hour' : 'hours'} left`;
  }
  const days = Math.floor(hours / 24);
  return `${days} days left`;
}

/** When a block is reached (or was), in ms. */
export function heightToTime(now: ChainNow, height: number): number {
  return now.timestamp + (height - now.height) * now.msPerBlock;
}

// ---------------------------------------------------------------------------
// MINTER and its admins

export interface MinterGroup {
  /** Approvals (or rejections) a decision needs: 40% of the admin rows. */
  needed: number;
  adminCount: number;
  /** Admins who can sign, by address, with their primary names. */
  admins: Map<string, string>;
  windowBlocks: number;
}

const groups = chainCache<MinterGroup>();

const PERCENT: Record<string, number> = {
  PCT20: 20,
  PCT40: 40,
  PCT60: 60,
  PCT80: 80,
  PCT100: 100,
};

/** Core's rule: approvals × 100 ≥ admin rows × the threshold's percent. */
export function approvalsNeeded(threshold: string, adminCount: number): number {
  if (threshold === 'NONE') return 0;
  if (threshold === 'ONE') return 1;
  return Math.ceil((adminCount * (PERCENT[threshold] ?? 40)) / 100);
}

export function loadMinterGroup(): Promise<MinterGroup> {
  return remembered(
    groups,
    'qmp:group',
    async () => {
      const [group, page] = await Promise.all([
        getJson(`/groups/${MINTER_GROUP_ID}`),
        getJson(`/groups/members/${MINTER_GROUP_ID}?onlyAdmins=true&limit=100`),
      ]);
      const info = record(group);
      const rows = records(record(page)?.members);
      const adminCount = num(record(page)?.adminCount) || rows.length;
      return {
        needed: approvalsNeeded(
          str(info?.approvalThreshold) || 'PCT40',
          adminCount
        ),
        adminCount,
        admins: new Map(
          rows
            .filter((row) => str(row.member) && row.member !== NULL_OWNER)
            .map((row) => [str(row.member), str(row.primaryName)])
        ),
        windowBlocks: num(info?.maximumBlockDelay) || WINDOW_BLOCKS,
      };
    },
    () => SLOW_TTL_MS
  );
}

export interface Membership {
  isMember: boolean;
  isAdmin: boolean;
}

const memberships = chainCache<Membership>();

export function loadMembership(address: string): Promise<Membership> {
  return remembered(
    memberships,
    `qmp:member:${address}`,
    async () => {
      const groupsOf = records(
        await getJson(`/groups/member/${encodeURIComponent(address)}`)
      );
      const minter = groupsOf.find((row) => row.groupId === MINTER_GROUP_ID);
      return { isMember: Boolean(minter), isAdmin: minter?.isAdmin === true };
    },
    () => 2 * 60_000
  );
}

const owners = chainCache<string>();

/** The account a name or an address stands for ('' when unknown). */
export function loadAddressOf(who: string): Promise<string> {
  if (isAccountAddress(who)) return Promise.resolve(who);
  return remembered(
    owners,
    `qmp:owner:${who.toLowerCase()}`,
    async () =>
      str(record(await getJson(`/names/${encodeURIComponent(who)}`))?.owner),
    () => 10 * 60_000
  );
}

const nominators = chainCache<boolean>();

/** A MINTER member at level 5+, or a Minter Admin, now. */
function mayNominate(name: string, nominee: string): Promise<boolean> {
  return remembered(
    nominators,
    `qmp:nominator:${name.toLowerCase()}`,
    async () => {
      const owner = await loadAddressOf(name);
      if (!owner || owner === nominee) return false;
      const [membership, account] = await Promise.all([
        loadMembership(owner),
        loadAccountInfo(owner),
      ]);
      return (
        membership.isAdmin ||
        (membership.isMember && (account?.level ?? 0) >= NOMINATOR_MIN_LEVEL)
      );
    },
    () => 10 * 60_000
  );
}

// ---------------------------------------------------------------------------
// Decisions

export type DecisionKind =
  | 'invite'
  | 'kick'
  | 'ban'
  | 'lift-ban'
  | 'add-admin'
  | 'remove-admin'
  | 'cancel-invite'
  | 'other';

export type DecisionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'other';

export interface DecisionInfo {
  signature: string;
  kind: DecisionKind;
  /** Whom it is about ('' when Core doesn't say). */
  subject: string;
  creator: string;
  reason: string;
  /** A ban's length, 0 for a permanent one. */
  banSeconds: number;
  status: DecisionStatus;
  timestamp: number;
  blockHeight: number | null;
  /** Each admin's latest answer. */
  approvers: string[];
  rejecters: string[];
  needed: number;
  /** While it waits: when it runs out. Once decided: about when. */
  endsAt: number | null;
  /**
   * The community's advisory Yes and No on a removal, a ban or a new Minter
   * Admin (null for the others; a nomination's are on the nomination).
   */
  votes: { yes: number; no: number } | null;
}

const KINDS: Record<string, DecisionKind> = {
  GROUP_INVITE: 'invite',
  GROUP_KICK: 'kick',
  GROUP_BAN: 'ban',
  CANCEL_GROUP_BAN: 'lift-ban',
  ADD_GROUP_ADMIN: 'add-admin',
  REMOVE_GROUP_ADMIN: 'remove-admin',
  CANCEL_GROUP_INVITE: 'cancel-invite',
};

const STATUSES: Record<string, DecisionStatus> = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
};

/** A MINTER change, as opposed to anything else in group 694. */
function isMinterDecision(tx: Record<string, unknown>): boolean {
  if (!(str(tx.type) in KINDS)) return false;
  if (typeof tx.groupId === 'number') return tx.groupId === MINTER_GROUP_ID;
  return tx.txGroupId === MINTER_GROUP_ID;
}

const pendings = chainCache<Record<string, unknown>[]>();

/** MINTER's decisions waiting for the Minter Admins now. */
export function loadPendingDecisions(): Promise<Record<string, unknown>[]> {
  return remembered(
    pendings,
    'qmp:pending',
    async () =>
      records(
        await getJson(
          `/transactions/pending?txGroupId=${MINTER_GROUP_ID}&limit=100`
        )
      ).filter(isMinterDecision),
    () => LIVE_TTL_MS
  );
}

const answerSets = chainCache<Map<string, boolean>>();

/** Each admin's latest confirmed answer on one decision. */
function loadAnswers(
  signature: string,
  startBlock: number,
  blockLimit: number,
  final: boolean
): Promise<Map<string, boolean>> {
  return remembered(
    answerSets,
    `qmp:answers:${signature}`,
    async () => {
      const latest = new Map<string, { at: number; approval: boolean }>();
      for (let page = 0; page < 10; page += 1) {
        const rows = records(
          await getJson(
            `/transactions/search?txType=GROUP_APPROVAL&confirmationStatus=CONFIRMED&startBlock=${startBlock}&blockLimit=${blockLimit}&limit=100&offset=${page * 100}`
          )
        );
        for (const row of rows) {
          if (row.pendingSignature !== signature) continue;
          const admin = str(row.creatorAddress);
          const at = num(row.timestamp);
          const before = latest.get(admin);
          if (!before || before.at <= at) {
            latest.set(admin, { at, approval: row.approval === true });
          }
        }
        if (rows.length < 100) break;
      }
      return new Map(
        [...latest].map(([admin, answer]) => [admin, answer.approval])
      );
    },
    () => (final ? Infinity : LIVE_TTL_MS)
  );
}

const decisions = chainCache<DecisionInfo | null>();

export function readDecision(
  tx: Record<string, unknown>,
  answers: Map<string, boolean>,
  group: MinterGroup,
  now: ChainNow
): DecisionInfo {
  const status = STATUSES[str(tx.approvalStatus)] ?? 'other';
  const blockHeight =
    typeof tx.blockHeight === 'number' ? tx.blockHeight : null;
  const counted = [...answers].filter(
    ([admin]) => status !== 'pending' || group.admins.has(admin)
  );
  const approvalHeight = num(tx.approvalHeight);
  let endsAt: number | null = null;
  if (status === 'pending' && blockHeight !== null) {
    endsAt = heightToTime(now, blockHeight + group.windowBlocks + 1);
  } else if (approvalHeight && blockHeight !== null) {
    endsAt =
      num(tx.timestamp) + (approvalHeight - blockHeight) * now.msPerBlock;
  }
  return {
    signature: str(tx.signature),
    kind: KINDS[str(tx.type)] ?? 'other',
    subject:
      str(tx.invitee) || str(tx.member) || str(tx.offender) || str(tx.admin),
    creator: str(tx.creatorAddress),
    reason: str(tx.reason),
    banSeconds: num(tx.timeToLive),
    status,
    timestamp: num(tx.timestamp),
    blockHeight,
    approvers: counted.filter(([, yes]) => yes).map(([admin]) => admin),
    rejecters: counted.filter(([, yes]) => !yes).map(([admin]) => admin),
    needed: group.needed,
    endsAt,
    votes: null,
  };
}

/** What Q-Mintership calls each kind in a community vote's identifier. */
const VOTE_WORDS: Partial<Record<DecisionKind, string>> = {
  kick: 'remove',
  ban: 'ban',
  'add-admin': 'admin',
};

/** When the votes on a decision stop counting. */
function votesUntil(decision: DecisionInfo): number {
  return decision.status === 'pending'
    ? Infinity
    : (decision.endsAt ?? Infinity);
}

/** One decision by its signature, or null when it isn't a MINTER change. */
export function loadDecision(signature: string): Promise<DecisionInfo | null> {
  return remembered(
    decisions,
    `qmp:decision:${signature}`,
    async () => {
      const tx = record(
        await getJson(
          `/transactions/signature/${encodeURIComponent(signature)}`
        )
      );
      if (!tx || !isMinterDecision(tx)) return null;
      const [group, now] = await Promise.all([
        loadMinterGroup(),
        loadChainNow(),
      ]);
      const start = typeof tx.blockHeight === 'number' ? tx.blockHeight : 0;
      const status = STATUSES[str(tx.approvalStatus)] ?? 'other';
      const end = num(tx.approvalHeight) || now.height;
      const answers = start
        ? await loadAnswers(
            signature,
            start,
            Math.max(1, Math.min(group.windowBlocks + 1, end - start + 1)),
            status !== 'pending'
          )
        : new Map<string, boolean>();
      const decision = readDecision(tx, answers, group, now);
      const word = VOTE_WORDS[decision.kind];
      if (word && decision.subject) {
        const key = `${word}-${decision.subject}`;
        const [rows, subjectName] = await Promise.all([
          searchJson(`qmp-vote-${key}-`),
          loadPrimaryName(decision.subject),
        ]);
        decision.votes = countVotes(
          rows,
          key,
          decision.timestamp,
          leftOutVoters(group, subjectName),
          votesUntil(decision)
        );
      }
      return decision;
    },
    (value) => (value && value.status !== 'pending' ? Infinity : LIVE_TTL_MS)
  );
}

// ---------------------------------------------------------------------------
// Nominations

export type NominationState =
  /** Published; no Minter Admin has signed yet. */
  | 'waiting'
  /** Its invite is collecting the Minter Admins' answers. */
  | 'signing'
  /** Approved; the nominee still has to press Join. */
  | 'approved'
  | 'joined'
  | 'expired'
  | 'rejected'
  /** Waited a full window without an admin signature. */
  | 'lapsed'
  /** Banned from MINTER: the ban has to be lifted first. */
  | 'blocked';

const OPEN_STATES: NominationState[] = [
  'waiting',
  'signing',
  'approved',
  'blocked',
];

export function isOpenNomination(state: NominationState): boolean {
  return OPEN_STATES.includes(state);
}

export interface NominationInfo {
  address: string;
  state: NominationState;
  /** The nominator's name ('' for one proposed on chain only). */
  nominator: string;
  supporters: string[];
  reason: string;
  links: string[];
  /** When the round began. */
  startedAt: number;
  votes: { yes: number; no: number };
  /** The round's invite: waiting for answers, or how it was decided. */
  invite: DecisionInfo | null;
  /** When it lapses, or when its invite runs out. */
  endsAt: number | null;
  comments: number;
}

interface QdnRow {
  name: string;
  identifier: string;
  created: number;
  publishedAt: number;
}

function readRows(value: unknown): QdnRow[] {
  return records(value)
    .map((row) => ({
      name: str(row.name),
      identifier: str(row.identifier),
      created: num(row.created),
      publishedAt: num(row.updated) || num(row.created),
    }))
    .filter((row) => row.name && row.identifier);
}

const SEARCH_PAGE = 100;
/** Q-Mintership reads up to 5 pages of a key too. */
const SEARCH_PAGES = 5;

/**
 * JSON rows whose identifier starts with this, newest first. With a limit,
 * just the newest that many; without one, every row (up to 500), so a busy
 * vote or comment thread counts in full.
 */
async function searchJson(
  identifier: string,
  limit?: number
): Promise<QdnRow[]> {
  const page = (size: number, offset: number) =>
    getJson(
      `/arbitrary/resources/searchsimple?service=JSON&identifier=${encodeURIComponent(identifier)}&prefix=true&limit=${size}&offset=${offset}&reverse=true`
    );
  if (limit !== undefined) return readRows(await page(limit, 0));
  const rows: QdnRow[] = [];
  for (let index = 0; index < SEARCH_PAGES; index += 1) {
    const raw = await page(SEARCH_PAGE, index * SEARCH_PAGE);
    rows.push(...readRows(raw));
    if (!Array.isArray(raw) || raw.length < SEARCH_PAGE) break;
  }
  return rows;
}

const inviteHistories = chainCache<Record<string, unknown>[]>();

/** MINTER invites for one account, newest first. */
function loadInvites(address: string): Promise<Record<string, unknown>[]> {
  return remembered(
    inviteHistories,
    `qmp:invites:${address}`,
    async () =>
      records(
        await getJson(
          `/transactions/search?txType=GROUP_INVITE&address=${encodeURIComponent(address)}&confirmationStatus=CONFIRMED&limit=20&reverse=true`
        )
      ).filter(
        (tx) => tx.groupId === MINTER_GROUP_ID && tx.invitee === address
      ),
    () => LIVE_TTL_MS
  );
}

const bodies = chainCache<Record<string, unknown> | null>();

function loadBody(
  service: string,
  name: string,
  identifier: string,
  version: number
): Promise<Record<string, unknown> | null> {
  return remembered(
    bodies,
    `qmp:body:${service}:${name}:${identifier}:${version}`,
    async () =>
      record(
        await getJson(
          `/arbitrary/${service}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
        ).catch(() => null)
      ),
    (value) => (value ? Infinity : 2 * 60_000)
  );
}

async function eligible(rows: QdnRow[], nominee: string): Promise<QdnRow[]> {
  const allowed = await Promise.all(
    rows.map((row) => mayNominate(row.name, nominee).catch(() => false))
  );
  return rows.filter((_, index) => allowed[index]);
}

/** Minter Admins answer on chain, and nobody votes on themselves. */
function leftOutVoters(group: MinterGroup, subjectName: string): Set<string> {
  return new Set(
    [...group.admins.values(), subjectName]
      .filter(Boolean)
      .map((name) => name.toLowerCase())
  );
}

/**
 * One name per account's newest vote, from the identifiers alone, cast
 * between `since` and `until` (when the decision was made). `key` is what
 * follows `qmp-vote-`: a nominee's address, or `remove-`, `ban-` or
 * `admin-` and the account a proposal is about.
 */
export function countVotes(
  rows: QdnRow[],
  key: string,
  since: number,
  leaveOut: Set<string>,
  until = Infinity
): { yes: number; no: number } {
  const newest = new Map<string, { at: number; yes: boolean }>();
  const pattern = new RegExp(`^qmp-vote-${key}-(yes|no)-[A-Za-z0-9]+$`);
  for (const row of rows) {
    const vote = pattern.exec(row.identifier);
    if (!vote || row.created < since - SLACK_MS) continue;
    if (row.created > until + SLACK_MS) continue;
    const voter = row.name.toLowerCase();
    if (leaveOut.has(voter)) continue;
    const before = newest.get(voter);
    if (!before || before.at < row.created) {
      newest.set(voter, { at: row.created, yes: vote[1] === 'yes' });
    }
  }
  const votes = [...newest.values()];
  return {
    yes: votes.filter((vote) => vote.yes).length,
    no: votes.filter((vote) => !vote.yes).length,
  };
}

const nominations = chainCache<NominationInfo | null>();

/** One person's nomination as it stands, or null when there has been none. */
export function loadNomination(who: string): Promise<NominationInfo | null> {
  return remembered(
    nominations,
    `qmp:nomination:${who.toLowerCase()}`,
    async () => {
      const address = await loadAddressOf(who);
      return address ? readNomination(address) : null;
    },
    () => LIVE_TTL_MS
  );
}

async function readNomination(address: string): Promise<NominationInfo | null> {
  const [
    nominationRows,
    supportRows,
    pending,
    membership,
    invites,
    stored,
    bans,
    now,
    group,
  ] = await Promise.all([
    searchJson(`qmp-nomination-${address}`, 20),
    searchJson(`qmp-support-${address}`, 50),
    loadPendingDecisions(),
    loadMembership(address),
    loadInvites(address),
    getJson(`/groups/invites/${encodeURIComponent(address)}`),
    getJson(`/groups/bans/${MINTER_GROUP_ID}`),
    loadChainNow(),
    loadMinterGroup(),
  ]);
  const windowMs = group.windowBlocks * now.msPerBlock;
  const entries = await eligible(
    nominationRows.filter(
      (row) => row.identifier === `qmp-nomination-${address}`
    ),
    address
  );
  const pendingTx =
    pending.find(
      (tx) => tx.type === 'GROUP_INVITE' && tx.invitee === address
    ) ?? null;
  const decided =
    invites.find((tx) =>
      ['APPROVED', 'REJECTED', 'EXPIRED'].includes(str(tx.approvalStatus))
    ) ?? null;

  // The records of the current round (Q-Mintership's pickRound, simplified).
  let round: QdnRow[];
  if (pendingTx) {
    round = entries.filter(
      (row) => row.publishedAt >= num(pendingTx.timestamp) - windowMs - SLACK_MS
    );
  } else {
    const after = decided
      ? entries.filter(
          (row) => row.publishedAt > num(decided.timestamp) + SLACK_MS
        )
      : entries;
    if (after.length) {
      const newest = Math.max(...after.map((row) => row.publishedAt));
      round = after.filter((row) => row.publishedAt >= newest - windowMs);
    } else if (decided) {
      const at = num(decided.timestamp);
      round = entries.filter(
        (row) =>
          row.publishedAt >= at - windowMs - SLACK_MS &&
          row.publishedAt <= at + SLACK_MS
      );
    } else {
      round = [];
    }
  }
  if (!round.length && !pendingTx) return null;
  round.sort((a, b) => a.created - b.created);

  const startedAt = round.length
    ? Math.min(...round.map((row) => row.publishedAt))
    : num(pendingTx?.timestamp) - windowMs;
  const roundInvite = pendingTx
    ? pendingTx
    : decided && num(decided.timestamp) >= startedAt - SLACK_MS
      ? decided
      : null;
  const storedInvite = records(stored).some(
    (row) => row.groupId === MINTER_GROUP_ID
  );
  const activeBan = records(bans).some(
    (row) =>
      row.offender === address &&
      (!num(row.expiry) || num(row.expiry) > Date.now())
  );

  let state: NominationState;
  const status = str(roundInvite?.approvalStatus);
  const newestPublish = round.length
    ? Math.max(...round.map((row) => row.publishedAt))
    : 0;
  if (membership.isMember) state = 'joined';
  else if (pendingTx) state = 'signing';
  else if (status === 'APPROVED') state = storedInvite ? 'approved' : 'joined';
  else if (status === 'EXPIRED') state = 'expired';
  else if (status === 'REJECTED') state = 'rejected';
  else if (storedInvite) state = 'approved';
  else if (activeBan) state = 'blocked';
  else {
    state =
      (Date.now() - newestPublish) / now.msPerBlock <= group.windowBlocks
        ? 'waiting'
        : 'lapsed';
  }

  const nominator = round[0]?.name ?? '';
  const support = await eligible(
    supportRows.filter(
      (row) =>
        row.identifier === `qmp-support-${address}` &&
        row.publishedAt >= startedAt - SLACK_MS
    ),
    address
  );
  const supporters = [
    ...new Set(
      [...round.slice(1), ...support]
        .map((row) => row.name)
        .filter((name) => name.toLowerCase() !== nominator.toLowerCase())
    ),
  ];

  const first = round[0];
  const body = first
    ? await loadBody('JSON', first.name, first.identifier, first.publishedAt)
    : null;
  const invite = roundInvite
    ? await loadDecision(str(roundInvite.signature))
    : null;

  const nomineeName = await loadPrimaryName(address);
  const leaveOut = leftOutVoters(group, nomineeName);
  const commentKeys = [address];
  if (roundInvite) commentKeys.push(str(roundInvite.signature).slice(0, 40));
  const [voteRows, ...commentRows] = await Promise.all([
    searchJson(`qmp-vote-${address}-`),
    ...commentKeys.map((key) => searchJson(`qmp-comment-${key}-`)),
  ]);
  // Votes count until the round was decided, or lapsed.
  const votesEnd =
    state === 'lapsed'
      ? newestPublish + windowMs
      : invite
        ? votesUntil(invite)
        : Infinity;
  const comments = new Set(
    commentRows
      .flat()
      .filter((row) => row.created >= startedAt - SLACK_MS)
      .map((row) => `${row.name}/${row.identifier}`)
  ).size;

  return {
    address,
    state,
    nominator,
    supporters,
    reason: str(body?.reason),
    links: list(body?.links)
      .map(str)
      .filter((link) => /^qortal:\/\//i.test(link))
      .slice(0, 5),
    startedAt,
    votes: countVotes(voteRows, address, startedAt, leaveOut, votesEnd),
    invite,
    endsAt:
      state === 'waiting'
        ? newestPublish + windowMs
        : state === 'signing'
          ? (invite?.endsAt ?? null)
          : null,
    comments,
  };
}

// ---------------------------------------------------------------------------
// The board: what is open now

export interface BoardInfo {
  /** Open nominations, the most urgent first. */
  open: NominationInfo[];
  /** Other decisions waiting for the Minter Admins. */
  decisions: DecisionInfo[];
  /** With nothing open: how the latest nominations ended. */
  recent: NominationInfo[];
}

const boards = chainCache<BoardInfo>();

function urgency(a: NominationInfo, b: NominationInfo): number {
  const rank = (info: NominationInfo) =>
    info.state === 'signing' ? 0 : info.state === 'approved' ? 1 : 2;
  return (
    rank(a) - rank(b) ||
    (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity) ||
    b.startedAt - a.startedAt
  );
}

export function loadBoard(): Promise<BoardInfo> {
  return remembered(
    boards,
    'qmp:board',
    async () => {
      const [rows, pending, now, group] = await Promise.all([
        searchJson('qmp-nomination-'),
        loadPendingDecisions(),
        loadChainNow(),
        loadMinterGroup(),
      ]);
      const windowMs = group.windowBlocks * now.msPerBlock;
      const newestByNominee = new Map<string, number>();
      for (const row of rows) {
        const nominee = row.identifier.slice('qmp-nomination-'.length);
        if (!isAccountAddress(nominee)) continue;
        newestByNominee.set(
          nominee,
          Math.max(newestByNominee.get(nominee) ?? 0, row.publishedAt)
        );
      }
      const invited = pending
        .filter((tx) => tx.type === 'GROUP_INVITE')
        .map((tx) => str(tx.invitee))
        .filter(Boolean);
      const fresh = [...newestByNominee]
        .filter(([, at]) => Date.now() - at <= windowMs + SLACK_MS)
        .map(([nominee]) => nominee);
      const candidates = [...new Set([...invited, ...fresh])].slice(
        0,
        BOARD_CANDIDATES
      );
      const looked = await Promise.all(
        candidates.map((address) => loadNomination(address).catch(() => null))
      );
      const open = looked
        .filter((info): info is NominationInfo => info !== null)
        .filter((info) => isOpenNomination(info.state))
        .sort(urgency);

      const others = pending.filter((tx) => tx.type !== 'GROUP_INVITE');
      const decided = await Promise.all(
        others
          .slice(0, 5)
          .map((tx) => loadDecision(str(tx.signature)).catch(() => null))
      );

      let recent: NominationInfo[] = [];
      if (!open.length) {
        const latest = [...newestByNominee]
          .sort((a, b) => b[1] - a[1])
          .slice(0, RECENT_SHOWN + 2)
          .map(([nominee]) => nominee);
        recent = (
          await Promise.all(
            latest.map((address) => loadNomination(address).catch(() => null))
          )
        )
          .filter((info): info is NominationInfo => info !== null)
          .slice(0, RECENT_SHOWN);
      }
      return {
        open,
        decisions: decided.filter(
          (info): info is DecisionInfo => info !== null
        ),
        recent,
      };
    },
    () => LIVE_TTL_MS
  );
}

// ---------------------------------------------------------------------------
// Accounts

export interface AccountSummary {
  address: string;
  /** An AT, such as a trade: no level, no MINTER. */
  isAt: boolean;
  level: number;
  blocksMinted: number;
  balance: number | null;
  membership: Membership;
}

const accounts = chainCache<AccountSummary | null>();

export function loadAccountSummary(
  who: string
): Promise<AccountSummary | null> {
  return remembered(
    accounts,
    `qmp:account:${who.toLowerCase()}`,
    async () => {
      const address = await loadAddressOf(who);
      if (!address) return null;
      const isAt = address.startsWith('A');
      const [info, balance, membership] = await Promise.all([
        isAt ? null : loadAccountInfo(address),
        getJson(`/addresses/balance/${encodeURIComponent(address)}`).catch(
          () => null
        ),
        isAt ? { isMember: false, isAdmin: false } : loadMembership(address),
      ]);
      return {
        address,
        isAt,
        level: info?.level ?? 0,
        blocksMinted: info?.blocksMinted ?? 0,
        balance: balance === null ? null : num(balance),
        membership,
      };
    },
    () => 2 * 60_000
  );
}

// ---------------------------------------------------------------------------
// Comments, Minter Admin polls and Q-Mintership 3's cards

export interface CommentInfo {
  name: string;
  text: string;
  edited: boolean;
  deleted: boolean;
  isReply: boolean;
  /** What it is about: a nominee's address, or a decision's signature. */
  nominee: string;
  decision: string;
  created: number;
}

const comments = chainCache<CommentInfo | null>();

const COMMENT_RE = /^qmp-comment-(.+)-[A-Za-z0-9]{6}$/;

export function loadComment(
  name: string,
  identifier: string
): Promise<CommentInfo | null> {
  return remembered(
    comments,
    `qmp:comment:${name}:${identifier}`,
    async () => {
      const key = COMMENT_RE.exec(identifier)?.[1];
      if (!key) return null;
      const rows = await searchJson(identifier, 5);
      const row = rows.find(
        (each) =>
          each.identifier === identifier &&
          each.name.toLowerCase() === name.toLowerCase()
      );
      const body = await loadBody(
        'JSON',
        name,
        identifier,
        row?.publishedAt ?? 0
      );
      if (!body) return null;
      let decision = '';
      if (!isAccountAddress(key)) {
        const pending = await loadPendingDecisions().catch(() => []);
        decision =
          str(
            pending.find((tx) => str(tx.signature).startsWith(key))?.signature
          ) || '';
      }
      return {
        name: row?.name || name,
        text: str(body.text),
        edited: body.edited === true,
        deleted: body.deleted === true,
        isReply: Boolean(str(body.replyTo)),
        nominee: isAccountAddress(key) ? key : '',
        decision,
        created: row?.created ?? 0,
      };
    },
    () => 2 * 60_000
  );
}

export interface AdminPollInfo {
  publisher: string;
  created: number;
  /** Minter Admins who voted: the votes themselves are encrypted. */
  voters: number;
}

const adminPolls = chainCache<AdminPollInfo | null>();

export function loadAdminPoll(id: string): Promise<AdminPollInfo | null> {
  return remembered(
    adminPolls,
    `qmp:adminpoll:${id}`,
    async () => {
      const search = (identifier: string) =>
        getJson(
          `/arbitrary/resources/searchsimple?service=DOCUMENT_PRIVATE&identifier=${encodeURIComponent(identifier)}&prefix=false&limit=100`
        ).then(readRows);
      const [polls, votes] = await Promise.all([
        search(`qmp-adminpoll-${id}`),
        search(`qmp-adminvote-${id}`),
      ]);
      const poll = polls
        .filter((row) => row.identifier === `qmp-adminpoll-${id}`)
        .sort((a, b) => a.created - b.created)[0];
      if (!poll) return null;
      return {
        publisher: poll.name,
        created: poll.created,
        voters: new Set(
          votes
            .filter((row) => row.identifier === `qmp-adminvote-${id}`)
            .map((row) => row.name.toLowerCase())
        ).size,
      };
    },
    () => 2 * 60_000
  );
}

export interface LegacyCardInfo {
  publisher: string;
  title: string;
  paragraphs: string[];
  nominee: string;
  nomineeAddress: string;
  created: number;
  /** Admin proposals (QM-AR) and nomination cards. */
  board: 'minter' | 'ar';
  poll: PollState | null;
}

const legacyCards = chainCache<LegacyCardInfo | null>();

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  nbsp: ' ',
};

/** Card HTML as plain paragraphs: never rendered as HTML. */
export function htmlParagraphs(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(
      /&(amp|lt|gt|quot|#39|nbsp);/g,
      (_, entity: string) => ENTITIES[entity]
    )
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function loadLegacyCard(
  identifier: string
): Promise<LegacyCardInfo | null> {
  return remembered(
    legacyCards,
    `qmp:legacy:${identifier}`,
    async () => {
      const board = identifier.startsWith('Minter-board-card-')
        ? 'minter'
        : identifier.startsWith('QM-AR-card-')
          ? 'ar'
          : null;
      if (!board) return null;
      const rows = readRows(
        await getJson(
          `/arbitrary/resources/searchsimple?service=BLOG_POST&identifier=${encodeURIComponent(identifier)}&prefix=false&limit=20`
        )
      )
        .filter((row) => row.identifier === identifier)
        .sort((a, b) => a.created - b.created);
      // The first publisher's card wins, as in Q-Mintership 3.
      const row = rows[0];
      if (!row) return null;
      const body = await loadBody(
        'BLOG_POST',
        row.name,
        identifier,
        row.publishedAt
      );
      if (!body) return null;
      const pollName = str(body.poll);
      return {
        publisher: row.name,
        title:
          str(body.header) ||
          (board === 'ar' ? 'Minter Admin proposal' : 'Nomination card'),
        paragraphs: htmlParagraphs(str(body.content)).slice(0, 6),
        nominee: str(body.nominee),
        nomineeAddress: str(body.nomineeAddress),
        created: row.created,
        board,
        poll: pollName ? await loadPoll(pollName).catch(() => null) : null,
      };
    },
    (value) => (value ? 10 * 60_000 : 60_000)
  );
}
