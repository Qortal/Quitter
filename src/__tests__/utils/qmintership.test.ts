import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetChainCache } from '../../utils/chainTx';
import {
  approvalsNeeded,
  countVotes,
  htmlParagraphs,
  loadBoard,
  loadDecision,
  loadNomination,
  timeLeft,
} from '../../utils/qmintership';

const NOW = 1_796_000_000_000;
const MS_PER_BLOCK = 60_000;
const TIP = 1_000_000;
const DAY = 86_400_000;

const addr = (start: string) => start.padEnd(34, '1');
const NOMINEE = addr('QNominee');
const ANN = addr('QAnn');
const BOB = addr('QBob');
const NULL_OWNER = 'QdSnUy6sUiEnaN87dWmE92g1uQjrvPgrWG';
const ADMINS = 'abcdefghjkmnpqrst'.split('').map((c) => addr(`QAdm${c}`));
const INVITE =
  '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7tA';
const KICK =
  '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7tB';

type World = {
  published: number;
  annLevel: number;
  member: boolean;
  pending: object[];
  approvals: object[];
  /** Extra comments on the nominee, past the first page of 100. */
  extraComments: number;
};

let world: World;

function reply(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function inviteTx(status = 'PENDING') {
  return {
    type: 'GROUP_INVITE',
    signature: INVITE,
    timestamp: NOW - DAY,
    blockHeight: TIP - 1440,
    creatorAddress: ADMINS[0],
    groupId: 694,
    txGroupId: 694,
    invitee: NOMINEE,
    approvalStatus: status,
  };
}

function row(name: string, identifier: string, created: number) {
  return { name, identifier, service: 'JSON', created };
}

function route(url: string) {
  if (url === '/groups/694') {
    return reply(200, { approvalThreshold: 'PCT40', maximumBlockDelay: 10080 });
  }
  if (url.startsWith('/groups/members/694?onlyAdmins=true')) {
    return reply(200, {
      adminCount: 20,
      members: [
        { member: NULL_OWNER, isAdmin: true },
        ...ADMINS.map((member, index) => ({
          member,
          isAdmin: true,
          primaryName: `Admin${index}`,
        })),
        { member: BOB, isAdmin: true, primaryName: 'Bob' },
      ],
    });
  }
  if (url === '/blocks/last')
    return reply(200, { height: TIP, timestamp: NOW });
  if (url === `/blocks/byheight/${TIP - 1000}`) {
    return reply(200, { timestamp: NOW - 1000 * MS_PER_BLOCK });
  }
  if (url.startsWith('/transactions/pending?txGroupId=694')) {
    return reply(200, world.pending);
  }
  if (url === `/groups/member/${NOMINEE}`) {
    return reply(200, world.member ? [{ groupId: 694, isAdmin: false }] : []);
  }
  if (url === `/groups/member/${ANN}`) {
    return reply(200, [{ groupId: 694, isAdmin: false }]);
  }
  if (url === `/groups/member/${BOB}`) {
    return reply(200, [{ groupId: 694, isAdmin: true }]);
  }
  if (url === `/addresses/${ANN}`) {
    return reply(200, { level: world.annLevel, blocksMinted: 700_000 });
  }
  if (url === `/addresses/${BOB}`) return reply(200, { level: 2 });
  if (url === '/names/Ann') return reply(200, { owner: ANN });
  if (url === '/names/Bob') return reply(200, { owner: BOB });
  if (url === `/names/primary/${NOMINEE}`) return reply(200, { name: 'Nora' });
  if (url === `/names/primary/${ANN}`) return reply(200, { name: 'Ann' });
  if (url.startsWith('/transactions/search?txType=GROUP_INVITE')) {
    return reply(200, world.pending.length ? [inviteTx()] : []);
  }
  if (url.startsWith('/transactions/search?txType=GROUP_APPROVAL')) {
    return reply(200, world.approvals);
  }
  if (url === `/transactions/signature/${INVITE}`) {
    return reply(200, inviteTx());
  }
  if (url === `/transactions/signature/${KICK}`) {
    return reply(200, world.pending[1] ?? world.pending[0]);
  }
  if (url === `/groups/invites/${NOMINEE}`) return reply(200, []);
  if (url === '/groups/bans/694') return reply(200, []);
  if (url === `/arbitrary/JSON/Ann/qmp-nomination-${NOMINEE}`) {
    return reply(200, {
      v: 1,
      nomineeAddress: NOMINEE,
      reason: 'Runs a node every day.',
      links: ['qortal://APP/Torq', 'https://example.com'],
    });
  }
  const search = /^\/arbitrary\/resources\/searchsimple\?(.*)$/.exec(url);
  if (search) {
    const id = new URLSearchParams(search[1]).get('identifier') || '';
    if (id === 'qmp-nomination-' || id === `qmp-nomination-${NOMINEE}`) {
      return reply(200, [
        row('Ann', `qmp-nomination-${NOMINEE}`, world.published),
      ]);
    }
    if (id === `qmp-support-${NOMINEE}`) {
      return reply(200, [
        row('Bob', `qmp-support-${NOMINEE}`, world.published + 1000),
      ]);
    }
    if (id === `qmp-vote-${NOMINEE}-`) {
      return reply(200, [
        row('Cy', `qmp-vote-${NOMINEE}-yes-abc123`, world.published + 3000),
        row('Cy', `qmp-vote-${NOMINEE}-no-abc124`, world.published + 2000),
        row('Dee', `qmp-vote-${NOMINEE}-no-def456`, world.published + 2000),
        // A Minter Admin answers on chain: their vote is left out.
        row('Admin1', `qmp-vote-${NOMINEE}-yes-ghi789`, world.published + 2000),
      ]);
    }
    if (id === `qmp-vote-remove-${ANN}-`) {
      return reply(200, [
        row('Cy', `qmp-vote-remove-${ANN}-yes-abc123`, NOW - DAY / 2),
        row('Dee', `qmp-vote-remove-${ANN}-no-def456`, NOW - DAY / 2),
        row('Eve', `qmp-vote-remove-${ANN}-yes-ghi789`, NOW - DAY / 2),
        // Ann can't vote on her own removal.
        row('Ann', `qmp-vote-remove-${ANN}-no-jkl012`, NOW - DAY / 2),
        // Cast before it was proposed: another round.
        row('Fay', `qmp-vote-remove-${ANN}-no-mno345`, NOW - 3 * DAY),
      ]);
    }
    if (id === `qmp-comment-${NOMINEE}-`) {
      const all = [
        row('Cy', `qmp-comment-${NOMINEE}-aaaaaa`, world.published + 5000),
        row('Dee', `qmp-comment-${NOMINEE}-bbbbbb`, world.published + 6000),
        ...Array.from({ length: world.extraComments }, (_, index) =>
          row('Eve', `qmp-comment-${NOMINEE}-x${index}`, world.published + 7000)
        ),
      ];
      const params = new URLSearchParams(search[1]);
      const offset = Number(params.get('offset') || 0);
      const limit = Number(params.get('limit') || 100);
      return reply(200, all.slice(offset, offset + limit));
    }
    return reply(200, []);
  }
  return reply(404);
}

beforeEach(() => {
  resetChainCache();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  world = {
    published: NOW - DAY,
    annLevel: 5,
    member: false,
    pending: [],
    approvals: [],
    extraComments: 0,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo) =>
      route(decodeURIComponent(String(input)))
    )
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Q-Mintership rules', () => {
  it('needs 40% of the admin rows, as Core counts them', () => {
    expect(approvalsNeeded('PCT40', 20)).toBe(8);
    expect(approvalsNeeded('PCT40', 19)).toBe(8);
    expect(approvalsNeeded('ONE', 19)).toBe(1);
  });

  it('says how long is left', () => {
    expect(timeLeft(NOW + 4.5 * DAY, NOW)).toBe('4 days left');
    expect(timeLeft(NOW + 5 * 3_600_000, NOW)).toBe('5 hours left');
    expect(timeLeft(NOW + 60_000, NOW)).toBe('Less than an hour left');
    expect(timeLeft(null, NOW)).toBe('');
  });

  it('turns card HTML into plain paragraphs', () => {
    expect(
      htmlParagraphs('<p>One &amp; two</p><p><br></p><p>Three<br>four</p>')
    ).toEqual(['One & two', 'Three', 'four']);
  });

  it("counts each voter's newest vote in this round", () => {
    const rows = [
      {
        name: 'Cy',
        identifier: `qmp-vote-${NOMINEE}-no-aaaaaa`,
        created: 10,
        publishedAt: 10,
      },
      {
        name: 'Cy',
        identifier: `qmp-vote-${NOMINEE}-yes-bbbbbb`,
        created: 20,
        publishedAt: 20,
      },
      {
        name: 'Old',
        identifier: `qmp-vote-${NOMINEE}-yes-cccccc`,
        created: -DAY,
        publishedAt: -DAY,
      },
    ];
    expect(countVotes(rows, NOMINEE, 0, new Set())).toEqual({ yes: 1, no: 0 });
  });
});

describe('loadNomination', () => {
  it('reads a nomination waiting for its first approval', async () => {
    const info = await loadNomination(NOMINEE);
    expect(info).toMatchObject({
      state: 'waiting',
      nominator: 'Ann',
      supporters: ['Bob'],
      reason: 'Runs a node every day.',
      links: ['qortal://APP/Torq'],
      votes: { yes: 1, no: 1 },
      comments: 2,
      invite: null,
    });
    expect(info?.endsAt).toBe(world.published + 10_080 * MS_PER_BLOCK);
  });

  it('counts every comment, past the first page of 100', async () => {
    world.extraComments = 150;
    const info = await loadNomination(NOMINEE);
    expect(info?.comments).toBe(152);
  });

  it('counts the Minter Admins’ latest answers once the invite is in', async () => {
    world.pending = [inviteTx()];
    world.approvals = [
      {
        pendingSignature: INVITE,
        creatorAddress: ADMINS[0],
        approval: true,
        timestamp: 1,
      },
      {
        pendingSignature: INVITE,
        creatorAddress: ADMINS[1],
        approval: true,
        timestamp: 2,
      },
      // A later answer replaces an earlier one.
      {
        pendingSignature: INVITE,
        creatorAddress: ADMINS[1],
        approval: false,
        timestamp: 3,
      },
      {
        pendingSignature: INVITE,
        creatorAddress: ADMINS[2],
        approval: true,
        timestamp: 4,
      },
      // Not an admin: doesn't count while it waits.
      {
        pendingSignature: INVITE,
        creatorAddress: ANN,
        approval: true,
        timestamp: 5,
      },
      {
        pendingSignature: KICK,
        creatorAddress: ADMINS[3],
        approval: true,
        timestamp: 6,
      },
    ];
    const info = await loadNomination(NOMINEE);
    expect(info?.state).toBe('signing');
    expect(info?.invite).toMatchObject({
      approvers: [ADMINS[0], ADMINS[2]],
      rejecters: [ADMINS[1]],
      needed: 8,
    });
    expect(info?.endsAt).toBe(NOW + (10_080 + 1 - 1440) * MS_PER_BLOCK);
  });

  it('lapses after a window with no admin signature', async () => {
    world.published = NOW - 8 * DAY;
    const info = await loadNomination(NOMINEE);
    expect(info?.state).toBe('lapsed');
    // The final score: the votes cast while it was open still count.
    expect(info?.votes).toEqual({ yes: 1, no: 1 });
  });

  it('stops counting votes once the window closed', () => {
    const rows = [
      {
        name: 'Cy',
        identifier: `qmp-vote-${NOMINEE}-yes-aaaaaa`,
        created: 10,
        publishedAt: 10,
      },
      {
        name: 'Late',
        identifier: `qmp-vote-${NOMINEE}-yes-bbbbbb`,
        created: 10 * DAY,
        publishedAt: 10 * DAY,
      },
    ];
    expect(countVotes(rows, NOMINEE, 0, new Set(), DAY)).toEqual({
      yes: 1,
      no: 0,
    });
  });

  it('says when the nominee joined', async () => {
    world.member = true;
    expect((await loadNomination(NOMINEE))?.state).toBe('joined');
  });

  it('finds a nominee by name', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = decodeURIComponent(String(input));
      return url === '/names/Nora'
        ? (reply(200, { owner: NOMINEE }) as unknown as Response)
        : (route(url) as unknown as Response);
    });
    expect((await loadNomination('Nora'))?.address).toBe(NOMINEE);
  });

  it('ignores a nomination from someone who may not nominate', async () => {
    world.annLevel = 3;
    expect(await loadNomination(NOMINEE)).toBeNull();
  });
});

describe('loadBoard and loadDecision', () => {
  it('lists open nominations and the other decisions waiting', async () => {
    world.pending = [
      {
        type: 'GROUP_KICK',
        signature: KICK,
        timestamp: NOW - DAY,
        blockHeight: TIP - 1440,
        creatorAddress: ADMINS[0],
        groupId: 694,
        txGroupId: 694,
        member: ANN,
        reason: 'Not minting',
        approvalStatus: 'PENDING',
      },
    ];
    const board = await loadBoard();
    expect(board.open.map((info) => [info.address, info.state])).toEqual([
      [NOMINEE, 'waiting'],
    ]);
    expect(board.decisions).toHaveLength(1);
    expect(board.decisions[0]).toMatchObject({
      kind: 'kick',
      subject: ANN,
      reason: 'Not minting',
      status: 'pending',
      votes: { yes: 2, no: 1 },
    });
    expect(board.recent).toEqual([]);
  });

  it('shows how the latest nominations ended when none is open', async () => {
    world.published = NOW - 30 * DAY;
    const board = await loadBoard();
    expect(board.open).toEqual([]);
    expect(board.recent.map((info) => info.state)).toEqual(['lapsed']);
  });

  it('reads a decision that is no MINTER change as none', async () => {
    vi.mocked(fetch).mockImplementation(
      async () =>
        reply(200, {
          type: 'PAYMENT',
          signature: INVITE,
        }) as unknown as Response
    );
    expect(await loadDecision(INVITE)).toBeNull();
  });
});
