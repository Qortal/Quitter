import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const { authState } = vi.hoisted(() => ({
  authState: {
    current: { name: 'bob', address: 'Qbob', publicKey: 'bobkey' },
  },
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: authState.current,
    identifierOperations: {
      buildSearchPrefix: async (entity: string) =>
        entity === 'POST' ? 'postprefix' : 'replyprefix',
    },
  }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => null,
}));

// The cards Torq already has, as they would sit inside a chain card.
vi.mock('../../components/QortalAppEmbed', () => ({
  QortalAppEmbeds: ({ source }: { source: string }) => (
    <div data-testid="app-card">{source}</div>
  ),
}));
vi.mock('../../components/QAppRichCards', () => ({
  RichQAppCard: ({ link }: { link: { kind: string; url: string } }) => (
    <div data-testid="rich-card">{`${link.kind} ${link.url}`}</div>
  ),
}));
vi.mock('../../components/GroupInviteEmbed', () => ({
  InviteCard: ({ groupId }: { groupId: number }) => (
    <button type="button" data-testid="group-card">
      group {groupId}
    </button>
  ),
}));
vi.mock('../../components/QuotedPostEmbed', () => ({
  QuotedPostEmbeds: ({ source }: { source: string }) => (
    <div data-testid="quoted-post">{source}</div>
  ),
}));

import { showSuccess } from 'qapp-core';
import { ChainEmbeds } from '../../components/chain/ChainEmbed';
import { ChainPage } from '../../components/chain/ChainPage';
import {
  buildBlockLink,
  buildTransactionLink,
  parseChainLink,
} from '../../utils/chainLinks';
import { resetChainCache } from '../../utils/chainTx';
import { explorerBlockLink } from '../../utils/qmintershipLinks';

const BASE =
  '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7t';
const SIG = {
  join: `${BASE}a`,
  invite: `${BASE}b`,
  poll: `${BASE}c`,
  vote: `${BASE}d`,
  rating: `${BASE}e`,
  order: `${BASE}f`,
  issue: `${BASE}g`,
  sponsor: `${BASE}h`,
  ownKey: `${BASE}i`,
  app: `${BASE}j`,
  post: `${BASE}k`,
  image: `${BASE}m`,
  fund: `${BASE}n`,
  gift: `${BASE}o`,
  chat: `${BASE}p`,
};
const FUND_AT = 'APr3tWBib5Ti77rm5NEggJcFt8pNem9bjq';
const NAMES: Record<string, string> = {
  Qbob: 'bob',
  Qann: 'Ann',
  Qcarl: 'Carl',
  Qminter: 'Minnie',
};

const BLOCK = {
  signature: 'blocksig',
  height: 2824768,
  timestamp: 1796739084997,
  transactionCount: 2,
  totalFees: '0.01003234',
  atCount: 167,
  onlineAccountsCount: 0,
  minterAddress: 'Qminter',
  minterLevel: 5,
};

function base(type: string, signature: string, fields: object = {}) {
  return {
    type,
    signature,
    blockHeight: 2824768,
    timestamp: 1796739014028,
    creatorAddress: 'Qann',
    fee: '0.01000000',
    ...fields,
  };
}

const TXS: Record<string, object> = {
  [SIG.join]: base('JOIN_GROUP', SIG.join, { groupId: 852 }),
  [SIG.invite]: base('GROUP_INVITE', SIG.invite, {
    groupId: 1033,
    invitee: 'Qcarl',
  }),
  [SIG.poll]: base('CREATE_POLL', SIG.poll, {
    pollName: 'colour',
    description: 'Which colour?',
    pollOptions: [{ optionName: 'Red' }, { optionName: 'Green' }],
  }),
  [SIG.vote]: base('VOTE_ON_POLL', SIG.vote, {
    pollName: 'colour',
    optionIndex: 1,
  }),
  [SIG.rating]: base('VOTE_ON_POLL', SIG.rating, {
    pollName: 'app-library-APP-rating-Q-Mail',
    optionIndex: 4,
  }),
  [SIG.order]: base('CREATE_ASSET_ORDER', SIG.order, {
    haveAssetId: 28,
    wantAssetId: 0,
    amount: '3.00000000',
    price: '125.00000000',
    haveAssetName: 'GBQ',
    wantAssetName: 'QORT',
    amountAssetId: 28,
    amountAssetName: 'GBQ',
    pricePair: 'QORT/GBQ',
  }),
  [SIG.issue]: base('ISSUE_ASSET', SIG.issue, {
    assetId: 96,
    assetName: 'ISK',
    quantity: '10000000000.00000000',
  }),
  [SIG.sponsor]: base('REWARD_SHARE', SIG.sponsor, {
    recipient: 'Qcarl',
    sharePercent: '0.00',
  }),
  [SIG.ownKey]: base('REWARD_SHARE', SIG.ownKey, {
    recipient: 'Qann',
    sharePercent: '0.00',
  }),
  [SIG.app]: base('ARBITRARY', SIG.app, {
    service: 1000,
    name: 'Q-Mail',
    identifier: 'default',
    method: 'PUT',
    size: 152432,
  }),
  [SIG.post]: base('ARBITRARY', SIG.post, {
    service: 800,
    name: 'Ann',
    identifier: 'postprefix123',
    method: 'PUT',
    size: 900,
  }),
  [SIG.image]: base('ARBITRARY', SIG.image, {
    service: 400,
    name: 'Ann',
    identifier: 'sunset',
    method: 'PUT',
    size: 2048,
  }),
  [SIG.fund]: base('DEPLOY_AT', SIG.fund, {
    aTAddress: FUND_AT,
    aTType: 'crowdfund',
    tags: 'q-fund',
    description: 'help-me',
  }),
  [SIG.gift]: base('PAYMENT', SIG.gift, {
    recipient: FUND_AT,
    amount: '50.00000000',
  }),
  [SIG.chat]: base('CHAT', SIG.chat, { data: 'secret words' }),
};

function reply(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function stubNode() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo) => {
      const url = decodeURIComponent(String(input));
      const tx = /^\/transactions\/signature\/(.+)$/.exec(url);
      if (tx) return TXS[tx[1]] ? reply(200, TXS[tx[1]]) : reply(404);
      const primary = /^\/names\/primary\/(.+)$/.exec(url);
      if (primary) {
        return NAMES[primary[1]]
          ? reply(200, { name: NAMES[primary[1]] })
          : reply(404);
      }
      if (url === '/polls/colour') {
        return reply(200, {
          pollName: 'colour',
          description: 'Which colour?',
          owner: 'Qann',
          pollOptions: [{ optionName: 'Red' }, { optionName: 'Green' }],
        });
      }
      if (url === '/polls/votes/colour') {
        return reply(200, {
          totalVotes: 4,
          voteCounts: [
            { optionName: 'Red', voteCount: 3 },
            { optionName: 'Green', voteCount: 1 },
          ],
          votes: [{ optionIndex: 0, voterPublicKey: 'bobkey' }],
        });
      }
      if (url === '/polls/app-library-APP-rating-Q-Mail') {
        return reply(200, {
          pollName: 'app-library-APP-rating-Q-Mail',
          pollOptions: ['1', '2', '3', '4', '5', 'initialValue-5'].map(
            (optionName) => ({ optionName })
          ),
        });
      }
      if (url === '/polls/votes/app-library-APP-rating-Q-Mail') {
        return reply(200, { totalVotes: 0, voteCounts: [], votes: [] });
      }
      if (url === `/assets/order/${SIG.order}`) {
        return reply(200, {
          amount: '3.00000000',
          fulfilled: '1.00000000',
          isClosed: false,
          isFulfilled: false,
        });
      }
      if (url === '/addresses/Qcarl') {
        return reply(200, { level: 1, blocksMinted: 36000 });
      }
      if (url === '/arbitrary/metadata/IMAGE/Ann/sunset') {
        return reply(200, { title: 'Sunset', description: 'Over the sea' });
      }
      if (url.startsWith('/transactions/search?txType=DEPLOY_AT')) {
        return reply(200, [TXS[SIG.fund]]);
      }
      if (url.startsWith('/arbitrary/resources/search')) {
        return reply(200, [
          { name: 'Iffi', identifier: 'q-fund_crowdfund_help-me_CNpvEo' },
        ]);
      }
      if (url === '/arbitrary/DOCUMENT/Iffi/q-fund_crowdfund_help-me_CNpvEo') {
        return reply(200, { deployedAT: { aTAddress: FUND_AT } });
      }
      if (url === '/blocks/byheight/2824768') return reply(200, BLOCK);
      if (url.startsWith('/transactions/block/blocksig')) {
        return reply(200, [TXS[SIG.join], TXS[SIG.chat]]);
      }
      return reply(404);
    })
  );
}

let qortalRequest: ReturnType<typeof vi.fn>;

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderLink(link: string, onDismiss?: () => void) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <ChainEmbeds source={link} onDismiss={onDismiss} />
                <Where />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

function renderTx(signature: string) {
  return renderLink(buildTransactionLink(signature));
}

beforeEach(() => {
  resetChainCache();
  vi.clearAllMocks();
  authState.current = { name: 'bob', address: 'Qbob', publicKey: 'bobkey' };
  stubNode();
  qortalRequest = vi.fn(async () => ({ signature: 'sent' }));
  vi.stubGlobal('qortalRequest', qortalRequest);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('group cards', () => {
  it("shows who joined, with the group's own card inside", async () => {
    renderTx(SIG.join);
    expect(await screen.findByText('Joined a group')).toBeInTheDocument();
    expect(await screen.findByText('Ann')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('group-card'));
    // The group's own card keeps its clicks.
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
    expect(screen.getByTestId('group-card')).toHaveTextContent('group 852');
  });

  it('names who was invited', async () => {
    renderTx(SIG.invite);
    expect(await screen.findByText('Invited to a group')).toBeInTheDocument();
    expect(await screen.findByText('Carl')).toBeInTheDocument();
    expect(screen.getByText('Invited')).toBeInTheDocument();
  });
});

describe('poll cards', () => {
  it('shows live results with your vote, and votes on another option', async () => {
    renderTx(SIG.poll);
    expect(await screen.findByText('Which colour?')).toBeInTheDocument();
    expect(await screen.findByText('75% · 3')).toBeInTheDocument();
    expect(screen.getByText('4 votes')).toBeInTheDocument();
    const [red, green] = screen
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('data-chain-poll-option'));
    expect(red).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(green);
    await waitFor(() =>
      expect(qortalRequest).toHaveBeenCalledWith({
        action: 'VOTE_ON_POLL',
        pollName: 'colour',
        optionIndex: 1,
      })
    );
    await waitFor(() =>
      expect(showSuccess).toHaveBeenCalledWith(
        'Vote sent. It counts once the next block is in.'
      )
    );
    expect(green).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it('shows what a vote chose', async () => {
    renderTx(SIG.vote);
    expect(await screen.findByText('Poll vote')).toBeInTheDocument();
    expect(await screen.findByText('Chose')).toBeInTheDocument();
    expect(screen.getAllByText('Green').length).toBeGreaterThan(0);
  });

  it('offers no voting in the composer', async () => {
    renderLink(buildTransactionLink(SIG.poll), vi.fn());
    expect(await screen.findByText('75% · 3')).toBeInTheDocument();
    expect(
      screen
        .queryAllByRole('button')
        .filter((button) => button.hasAttribute('data-chain-poll-option'))
    ).toHaveLength(0);
  });

  it("shows a rating of an app as stars, with the app's card", async () => {
    renderTx(SIG.rating);
    expect(await screen.findByText('App rated')).toBeInTheDocument();
    expect(await screen.findByText('5 of 5')).toBeInTheDocument();
    expect(screen.getByTestId('app-card')).toHaveTextContent(
      'qortal://APP/Q-Mail'
    );
  });
});

describe('asset cards', () => {
  it("shows an order's live fill and the asset's card", async () => {
    renderTx(SIG.order);
    expect(await screen.findByText('Asset for sale')).toBeInTheDocument();
    expect(await screen.findByText('Part filled')).toBeInTheDocument();
    expect(screen.getByText('at 125 QORT each')).toBeInTheDocument();
    expect(screen.getByText('1 of 3 filled')).toBeInTheDocument();
    expect(screen.getByTestId('rich-card')).toHaveTextContent(
      'qasset qortal://APP/Q-Assets/assetexplorer/28'
    );
  });

  it('shows an issued asset by its card', async () => {
    renderTx(SIG.issue);
    expect(await screen.findByText('Asset issued')).toBeInTheDocument();
    expect(screen.getByTestId('rich-card')).toHaveTextContent(
      'assetexplorer/96'
    );
  });

  it('shows a crowdfund by its Q-Fund page', async () => {
    renderTx(SIG.fund);
    expect(await screen.findByText('Crowdfund started')).toBeInTheDocument();
    expect(await screen.findByTestId('rich-card')).toHaveTextContent(
      'qfund qortal://APP/Q-Fund/crowdfund/Iffi/q-fund_crowdfund_help-me_CNpvEo'
    );
  });

  it('shows a gift to a crowdfund', async () => {
    renderTx(SIG.gift);
    expect(await screen.findByText('Crowdfund gift')).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
    expect(await screen.findByTestId('rich-card')).toHaveTextContent('qfund');
  });
});

describe('minting cards', () => {
  it('shows a sponsorship with the new minter’s level', async () => {
    renderTx(SIG.sponsor);
    expect(await screen.findByText('Sponsorship')).toBeInTheDocument();
    expect(
      await screen.findByText('Level 1 · 36,000 blocks minted')
    ).toBeInTheDocument();
    expect(screen.getByText('0% of the rewards')).toBeInTheDocument();
  });

  it('shows a reward share to oneself as a minting key', async () => {
    renderTx(SIG.ownKey);
    expect(await screen.findByText('Minting key')).toBeInTheDocument();
  });

  it('shows a block, and opens its page', async () => {
    renderLink(buildBlockLink(2824768));
    expect(await screen.findByText('2,824,768')).toBeInTheDocument();
    expect(
      screen.getByText('2 transactions · 167 AT runs')
    ).toBeInTheDocument();
    expect(await screen.findByText('Minnie')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open in Q-Mintership Explorer' })
    ).toHaveAttribute('data-chain-explorer', explorerBlockLink(2824768));
    fireEvent.click(screen.getByRole('link'));
    expect(screen.getByTestId('where')).toHaveTextContent('/block/2824768');
  });

  it("lists a block's transactions on its page, chats without their sender", async () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter initialEntries={['/block/2824768']}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  <ChainPage
                    link={parseChainLink(buildBlockLink(2824768))!}
                    onBack={vi.fn()}
                  />
                  <Where />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    );
    const list = await screen.findByTestId('block-transactions');
    // The page's own Explorer button, beside the block card's.
    const explorer = screen.getByText('Explorer').closest('button');
    expect(explorer).toHaveAttribute(
      'data-chain-explorer',
      explorerBlockLink(2824768)
    );
    expect(list).toHaveTextContent('Joined a group');
    expect(list).toHaveTextContent('Private message');
    fireEvent.click(screen.getByText('Joined a group'));
    expect(screen.getByTestId('where')).toHaveTextContent(`/tx/${SIG.join}`);
  });
});

describe('QDN publish cards', () => {
  it("shows a published app by the app's card", async () => {
    renderTx(SIG.app);
    expect(await screen.findByText('App published')).toBeInTheDocument();
    expect(screen.getByText('App · 149 KB')).toBeInTheDocument();
    expect(screen.getByTestId('app-card')).toHaveTextContent(
      'qortal://APP/Q-Mail'
    );
  });

  it('shows a published Torq post as a quoted post', async () => {
    renderTx(SIG.post);
    expect(await screen.findByTestId('quoted-post')).toHaveTextContent(
      'qortal://APP/Torq/post/Ann/postprefix123'
    );
  });

  it('shows anything else by its title and words', async () => {
    renderTx(SIG.image);
    expect(await screen.findByText('Published on QDN')).toBeInTheDocument();
    expect(screen.getByText('Image · 2 KB')).toBeInTheDocument();
    expect(await screen.findByText('Sunset')).toBeInTheDocument();
    expect(screen.getByText('Over the sea')).toBeInTheDocument();
  });
});
