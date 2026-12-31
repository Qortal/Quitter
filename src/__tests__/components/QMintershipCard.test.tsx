import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: { name: 'bob', address: 'Qbob', publicKey: 'bobkey' },
    identifierOperations: { buildSearchPrefix: async () => 'prefix' },
  }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => null,
}));

const { openApp } = vi.hoisted(() => ({ openApp: vi.fn(async () => {}) }));
vi.mock('../../utils/qortalAppMetadata', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openQortalAppOrWebsite: openApp,
}));

vi.mock('../../utils/qmintership', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadNomination: vi.fn(),
  loadBoard: vi.fn(),
  loadDecision: vi.fn(),
  loadAccountSummary: vi.fn(),
  loadAdminPoll: vi.fn(),
  loadComment: vi.fn(),
  loadLegacyCard: vi.fn(),
}));

import { QMintershipCard } from '../../components/qmintership/QMintershipCard';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import * as data from '../../utils/qmintership';
import type { DecisionInfo, NominationInfo } from '../../utils/qmintership';
import {
  explorerTxLink,
  parseQMintershipLink,
} from '../../utils/qmintershipLinks';
import { resetChainCache } from '../../utils/chainTx';

const DAY = 86_400_000;
const addr = (start: string) => start.padEnd(34, '1');
const NORA = addr('QNora');
const PIA = addr('QPia');
const ANN = addr('QAnn');
const ADMIN = addr('QAdm');
const SIG =
  '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7tA';
const PAY =
  '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7tP';
const NAMES: Record<string, string> = {
  [NORA]: 'Nora',
  [PIA]: 'Pia',
  [ANN]: 'Ann',
  [ADMIN]: 'Adam',
};

function decision(fields: Partial<DecisionInfo> = {}): DecisionInfo {
  return {
    signature: SIG,
    kind: 'invite',
    subject: NORA,
    creator: ADMIN,
    reason: '',
    banSeconds: 0,
    status: 'pending',
    timestamp: Date.now() - DAY,
    blockHeight: 100,
    approvers: [ADMIN, ANN, PIA],
    rejecters: [addr('QRej')],
    needed: 8,
    endsAt: Date.now() + 4.5 * DAY,
    votes: null,
    ...fields,
  };
}

function nomination(fields: Partial<NominationInfo> = {}): NominationInfo {
  return {
    address: NORA,
    state: 'signing',
    nominator: 'Ann',
    supporters: ['Bob'],
    reason: 'Runs a node every day.',
    links: [],
    startedAt: Date.now() - 2 * DAY,
    votes: { yes: 4, no: 1 },
    invite: decision(),
    endsAt: Date.now() + 4.5 * DAY,
    comments: 2,
    ...fields,
  };
}

function reply(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function renderLink(url: string) {
  const link = parseQMintershipLink(url);
  if (!link) throw new Error(`Not a Q-Mintership link: ${url}`);
  return render(
    <ThemeProvider theme={createTheme()}>
      <MemoryRouter>
        <QMintershipCard link={link} />
      </MemoryRouter>
    </ThemeProvider>
  );
}

beforeEach(() => {
  resetChainCache();
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo) => {
      const url = decodeURIComponent(String(input));
      const primary = /^\/names\/primary\/(.+)$/.exec(url);
      if (primary) {
        return NAMES[primary[1]]
          ? reply(200, { name: NAMES[primary[1]] })
          : reply(404);
      }
      if (url === `/transactions/signature/${PAY}`) {
        return reply(200, {
          type: 'PAYMENT',
          signature: PAY,
          timestamp: Date.now() - DAY,
          blockHeight: 2824768,
          creatorAddress: ANN,
          recipient: NORA,
          amount: '5.00000000',
          fee: '0.00100000',
        });
      }
      return reply(404);
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('nomination card', () => {
  it('shows who, by whom, the approvals and the time left', async () => {
    vi.mocked(data.loadNomination).mockResolvedValue(nomination());
    vi.mocked(data.loadAccountSummary).mockResolvedValue(null);
    renderLink(`qortal://APP/Q-Mintership+/nominations/${NORA}`);
    expect(await screen.findByText('Collecting approvals')).toBeInTheDocument();
    expect(await screen.findByText('Nora')).toBeInTheDocument();
    expect(screen.getByText('Ann')).toBeInTheDocument();
    expect(screen.getByText(/also supported by Bob/)).toBeInTheDocument();
    expect(screen.getByText('Runs a node every day.')).toBeInTheDocument();
    expect(screen.getByText('Score so far')).toBeInTheDocument();
    expect(
      screen.getByLabelText('3 of 8 approvals, 1 rejected')
    ).toBeInTheDocument();
    expect(screen.getByText('8 needed', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('4 days left')).toBeInTheDocument();
    expect(screen.getByText('2 comments')).toBeInTheDocument();
    expect(screen.getByLabelText('Community: 4 yes, 1 no')).toBeInTheDocument();

    // A Q-Mintership+ link opens in Q-Mintership.
    fireEvent.click(
      screen.getByRole('button', { name: /Open in Q-Mintership/ })
    );
    expect(openApp).toHaveBeenCalledWith(
      `qortal://APP/Q-Mintership/nominations/${NORA}`
    );
  });

  it('shows the final score once the Minter Admins decided', async () => {
    vi.mocked(data.loadNomination).mockResolvedValue(
      nomination({
        state: 'joined',
        endsAt: null,
        votes: { yes: 9, no: 3 },
        invite: decision({
          status: 'approved',
          approvers: Array.from({ length: 9 }, (_, i) => addr(`QA${i}`)),
          rejecters: [addr('QRej')],
        }),
      })
    );
    vi.mocked(data.loadAccountSummary).mockResolvedValue(null);
    renderLink(`qortal://APP/Q-Mintership/nominations/${NORA}`);
    expect(await screen.findByText('Final score')).toBeInTheDocument();
    expect(
      screen.getByText('Passed with 9 of 8 approvals')
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText('9 of 8 approvals, 1 rejected')
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Community: 9 yes, 3 no')).toBeInTheDocument();
    expect(screen.getByText('· 75% yes')).toBeInTheDocument();
    expect(screen.queryByText(/left$/)).toBeNull();
  });

  it('shows a rejection and a lapse as their final score', async () => {
    vi.mocked(data.loadNomination).mockResolvedValue(
      nomination({
        state: 'rejected',
        endsAt: null,
        votes: { yes: 0, no: 0 },
        invite: decision({
          status: 'rejected',
          approvers: [ADMIN],
          rejecters: Array.from({ length: 8 }, (_, i) => addr(`QR${i}`)),
        }),
      })
    );
    vi.mocked(data.loadAccountSummary).mockResolvedValue(null);
    const { unmount } = renderLink(
      `qortal://APP/Q-Mintership/nominations/${NORA}`
    );
    expect(
      await screen.findByText('Rejected by 8 Minter Admins')
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Community/)).toBeNull();
    unmount();

    resetChainCache();
    vi.mocked(data.loadNomination).mockResolvedValue(
      nomination({
        address: PIA,
        state: 'lapsed',
        endsAt: null,
        invite: null,
        votes: { yes: 2, no: 1 },
      })
    );
    renderLink(`qortal://APP/Q-Mintership/nominations/${PIA}`);
    expect(await screen.findByText('Final score')).toBeInTheDocument();
    expect(
      screen.getByText('No Minter Admin signed the invite in time.')
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Community: 2 yes, 1 no')).toBeInTheDocument();
  });

  it('says when there is no nomination', async () => {
    vi.mocked(data.loadNomination).mockResolvedValue(null);
    renderLink(`qortal://APP/Q-Mintership/nominations/${NORA}`);
    expect(
      await screen.findByText('No nomination for this account yet.')
    ).toBeInTheDocument();
  });
});

describe('board card', () => {
  it('lists the open nominations, each opening its own page', async () => {
    vi.mocked(data.loadBoard).mockResolvedValue({
      open: [
        nomination(),
        nomination({
          address: PIA,
          state: 'waiting',
          nominator: 'Adam',
          supporters: [],
          invite: null,
          endsAt: Date.now() + 3.2 * DAY,
        }),
      ],
      decisions: [
        decision({ kind: 'kick', subject: ANN, signature: PAY, approvers: [] }),
      ],
      recent: [],
    });
    renderLink('qortal://APP/Q-Mintership');
    expect(await screen.findByText('2 open nominations')).toBeInTheDocument();
    expect(
      screen.getByText('1 other decision waits for the Minter Admins')
    ).toBeInTheDocument();
    expect(await screen.findByText('Pia')).toBeInTheDocument();
    expect(
      screen.getByText('by Ann · +1 supporter · 3 of 8 approvals')
    ).toBeInTheDocument();
    expect(screen.getByText('by Adam · 3 days left')).toBeInTheDocument();
    expect(screen.getByText(/^Remove/)).toBeInTheDocument();

    const row = document.querySelector(`[data-qmp-nominee="${PIA}"]`);
    fireEvent.click(row as Element);
    expect(openApp).toHaveBeenCalledWith(
      `qortal://APP/Q-Mintership/nominations/${PIA}`
    );
  });

  it('shows how the latest ones ended when none is open', async () => {
    vi.mocked(data.loadBoard).mockResolvedValue({
      open: [],
      decisions: [],
      recent: [nomination({ state: 'joined', endsAt: null })],
    });
    renderLink('qortal://APP/Q-Mintership/decisions?show=nominations');
    expect(
      await screen.findByText('No nominations are open right now')
    ).toBeInTheDocument();
    expect(screen.getByText('Latest nominations')).toBeInTheDocument();
    expect(screen.getByText('Joined MINTER')).toBeInTheDocument();
    // Each ended one shows how it was scored.
    expect(
      screen.getByText(
        'by Ann · +1 supporter · 3 approved · 1 rejected · community 4 yes, 1 no'
      )
    ).toBeInTheDocument();
  });
});

describe('other Q-Mintership cards', () => {
  it('shows a decision with its proposer and answers', async () => {
    vi.mocked(data.loadDecision).mockResolvedValue(
      decision({ kind: 'add-admin', subject: ANN, creator: ANN })
    );
    renderLink(`qortal://APP/Q-Mintership/decisions/${SIG}`);
    expect(
      await screen.findByText(/proposed becoming a Minter Admin/)
    ).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(
      screen.getByLabelText('3 of 8 approvals, 1 rejected')
    ).toBeInTheDocument();
  });

  it('shows a decided removal with its final score and community vote', async () => {
    vi.mocked(data.loadDecision).mockResolvedValue(
      decision({
        kind: 'kick',
        subject: ANN,
        status: 'approved',
        approvers: Array.from({ length: 10 }, (_, i) => addr(`QA${i}`)),
        rejecters: [],
        votes: { yes: 5, no: 2 },
      })
    );
    renderLink(`qortal://APP/Q-Mintership/decisions/${SIG}`);
    expect(await screen.findByText('Final score')).toBeInTheDocument();
    expect(
      screen.getByText('Passed with 10 of 8 approvals')
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Community: 5 yes, 2 no')).toBeInTheDocument();
  });

  it("shows a Q-Mintership 3 card's poll as a score", async () => {
    vi.mocked(data.loadLegacyCard).mockResolvedValue({
      publisher: 'igorcoin',
      title: 'Stone',
      paragraphs: ['A nutritionist on Quitter.'],
      nominee: 'Stone Golem',
      nomineeAddress: NORA,
      created: Date.now() - 30 * DAY,
      board: 'minter',
      poll: {
        pollName: 'Minter-board-card-bAcewe-poll',
        description: '',
        owner: ANN,
        options: ['Yes', 'No'],
        counts: [6, 1],
        total: 7,
        votes: {},
      },
    } as never);
    renderLink(
      'qortal://APP/Q-Mintership/history/card/Minter-board-card-bAcewe'
    );
    expect(await screen.findByText('Poll · 7 votes')).toBeInTheDocument();
    expect(screen.getByLabelText('Poll: 6 yes, 1 no')).toBeInTheDocument();
    expect(screen.getByText('· 86% yes')).toBeInTheDocument();
  });

  it('shows an Explorer account with its role in MINTER', async () => {
    vi.mocked(data.loadAccountSummary).mockResolvedValue({
      address: ANN,
      isAt: false,
      level: 5,
      blocksMinted: 835_000,
      balance: 239.3,
      membership: { isMember: true, isAdmin: true },
    });
    renderLink(`qortal://APP/Q-Mintership/explorer/account/${ANN}/names`);
    expect(await screen.findByText('Minter Admin')).toBeInTheDocument();
    expect(screen.getByText('Names')).toBeInTheDocument();
    expect(
      screen.getByText('Level 5 · 835,000 blocks minted')
    ).toBeInTheDocument();
    expect(screen.getByText('239.3 QORT')).toBeInTheDocument();
  });

  it('shows a Minter Admin poll as locked', async () => {
    vi.mocked(data.loadAdminPoll).mockResolvedValue({
      publisher: 'Adam',
      created: Date.now() - DAY,
      voters: 5,
    });
    renderLink('qortal://APP/Q-Mintership/decisions/polls/lvl5adm1');
    expect(
      screen.getByText('Only Minter Admins can read this poll')
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/5 Minter Admins voted/)
    ).toBeInTheDocument();
  });

  it('shows a comment and what it is about', async () => {
    vi.mocked(data.loadComment).mockResolvedValue({
      name: 'Cy',
      text: 'Good node, always up.',
      edited: false,
      deleted: false,
      isReply: true,
      nominee: NORA,
      decision: '',
      created: Date.now() - DAY,
    });
    renderLink(
      `qortal://APP/Q-Mintership/comments/Cy/qmp-comment-${NORA}-aaaaaa`
    );
    expect(
      await screen.findByText('Good node, always up.')
    ).toBeInTheDocument();
    expect(screen.getByText('Reply')).toBeInTheDocument();
    expect(screen.getByText(/On the nomination of/)).toBeInTheDocument();
    expect(await screen.findByText('Nora')).toBeInTheDocument();
  });

  it("shows an Explorer transaction as the chain's own card", async () => {
    renderLink(explorerTxLink(PAY));
    const card = await screen.findByText('Payment');
    expect(card).toBeInTheDocument();
    await waitFor(() =>
      expect(
        document.querySelector(`[data-chain-explorer="${explorerTxLink(PAY)}"]`)
      ).not.toBeNull()
    );
  });
});

describe('in a post', () => {
  it('shows a Q-Mintership link as its card, not the plain app card', async () => {
    vi.mocked(data.loadNomination).mockResolvedValue(nomination());
    vi.mocked(data.loadAccountSummary).mockResolvedValue(null);
    render(
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter>
          <QortalAppEmbeds
            source={`Please look: qortal://APP/Q-Mintership/nominations/${NORA}`}
          />
        </MemoryRouter>
      </ThemeProvider>
    );
    expect(await screen.findByTestId('qmintership-card')).toBeInTheDocument();
    expect(await screen.findByText('Collecting approvals')).toBeInTheDocument();
  });
});
