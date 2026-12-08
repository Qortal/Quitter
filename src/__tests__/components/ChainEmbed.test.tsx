import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const { authState } = vi.hoisted(() => ({
  authState: { current: { name: 'bob', address: 'Qbob' } },
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: authState.current }),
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

import { ChainEmbeds } from '../../components/chain/ChainEmbed';
import { ChainPage } from '../../components/chain/ChainPage';
import { cardEmbedUrls } from '../../components/CardEmbeds';
import {
  buildTradeLink,
  buildTransactionLink,
  parseChainLink,
} from '../../utils/chainLinks';
import { resetChainCache } from '../../utils/chainTx';
import { visiblePostText } from '../../utils/quitterCompat';
import {
  explorerAccountLink,
  explorerTxLink,
} from '../../utils/qmintershipLinks';

const SIG = {
  deploy:
    '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7tn',
  buy: '3e5PRV8AJUMHEfodKpLH2GZDtv1uMhqZr9vF1PZqJ7qY2kqgW8kKQb5D2hqT1wPHUDnQ9vV8zVJ6M3dV8bYbYbYb',
  sell: '5DVi3rtFiUVC9j7ZAaq7z9Z7tv1uMhqZr9vF1PZqJ7qY2kqgW8kKQb5D2hqT1wPHUDnQ9vV8zVJ6M3dV8bYbYbYb',
  pay: '3bWdSaxdRwdQKZTd2jLYjXDjtv1uMhqZr9vF1PZqJ7qY2kqgW8kKQb5D2hqT1wPHUDnQ9vV8zVJ6M3dV8bYbYbYb',
  chat: '7BS2PiLAGwxZHqcm1KpRn1z6tv1uMhqZr9vF1PZqJ7qY2kqgW8kKQb5D2hqT1wPHUDnQ9vV8zVJ6M3dV8bYbYbYb',
  gone: '2gone9LAGwxZHqcm1KpRn1z6tv1uMhqZr9vF1PZqJ7qY2kqgW8kKQb5D2hqT1wPHUDnQ9vV8zVJ6M3dV8bYbYbYb',
};
const AT = 'AQsU3Xs4JVxobi8oThFsHPTgVvVQ9kx9Hq';

const NAMES: Record<string, string> = {
  Qseller: 'Sally',
  Qbuyer: 'Bram',
  Qbob: 'bob',
};

const TXS: Record<string, unknown> = {
  [SIG.deploy]: {
    type: 'DEPLOY_AT',
    signature: SIG.deploy,
    timestamp: 1796731711687,
    blockHeight: 2824668,
    creatorAddress: 'Qseller',
    aTAddress: AT,
    aTType: 'ACCT',
    creationBytes: 'LONG',
  },
  [SIG.buy]: {
    type: 'BUY_NAME',
    signature: SIG.buy,
    timestamp: 1796503889130,
    blockHeight: 2821548,
    creatorAddress: 'Qbuyer',
    name: 'CodeRedDewGirl',
    amount: '5.00000000',
    seller: 'Qseller',
  },
  [SIG.sell]: {
    type: 'SELL_NAME',
    signature: SIG.sell,
    timestamp: 1796503788358,
    blockHeight: 2821547,
    creatorAddress: 'Qseller',
    name: 'CodeRedDewGirl',
    amount: '5.00000000',
  },
  [SIG.pay]: {
    type: 'PAYMENT',
    signature: SIG.pay,
    timestamp: 1796737687798,
    creatorAddress: 'Qbob',
    recipient: 'Qbuyer',
    amount: '193.00000000',
  },
  [SIG.chat]: {
    type: 'CHAT',
    signature: SIG.chat,
    blockHeight: 5,
    creatorAddress: 'Qbob',
    recipient: 'Qbuyer',
    data: 'secret',
  },
};

function reply(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function stubNode() {
  const fetchMock = vi.fn(async (input: RequestInfo) => {
    const url = String(input);
    const tx = url.match(/^\/transactions\/signature\/(.+)$/);
    if (tx) return TXS[tx[1]] ? reply(200, TXS[tx[1]]) : reply(404);
    if (url === `/crosschain/trade/${AT}`) {
      return reply(200, {
        qortalAtAddress: AT,
        qortalCreator: 'Qseller',
        qortalPartnerAddress: 'Qtradekey',
        qortalPartnerReceivingAddress: 'Qbuyer',
        qortAmount: '10.00000000',
        expectedForeignAmount: '0.03485000',
        mode: 'REDEEMED',
        foreignBlockchain: 'LITECOIN',
        creationTimestamp: 1793473739739,
      });
    }
    const primary = url.match(/^\/names\/primary\/(.+)$/);
    if (primary) {
      const name = NAMES[decodeURIComponent(primary[1])];
      return name ? reply(200, { name }) : reply(404);
    }
    if (url === '/names/CodeRedDewGirl') {
      return reply(200, {
        name: 'CodeRedDewGirl',
        owner: 'Qbuyer',
        isForSale: false,
        salePrice: '5.00000000',
      });
    }
    return reply(404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}</div>;
}

function renderCards(source: string, onDismiss?: (url: string) => void) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <ChainEmbeds source={source} onDismiss={onDismiss} />
                <Where />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe('chain cards', () => {
  beforeEach(() => {
    resetChainCache();
    authState.current = { name: 'bob', address: 'Qbob' };
    stubNode();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a trade from the signature of its offer', async () => {
    renderCards(`Sold! ${buildTransactionLink(SIG.deploy)}`);
    expect(await screen.findByText('QORT ⇄ LTC trade')).toBeInTheDocument();
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(screen.getByText('0.03485')).toBeInTheDocument();
    expect(screen.getByText('1 QORT = 0.003485 LTC')).toBeInTheDocument();
    expect(await screen.findByText('Sally')).toBeInTheDocument();
    expect(await screen.findByText('Bram')).toBeInTheDocument();
    expect(screen.getByText(/Block 2,824,668/)).toBeInTheDocument();
  });

  it('shows a trade by its address', async () => {
    renderCards(buildTradeLink(AT));
    expect(await screen.findByText('Completed')).toBeInTheDocument();
    expect(screen.getByText(/Offered/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Copy trade address' })
    ).toBeInTheDocument();
  });

  it('opens a trade in Q-Mintership Explorer, by its AT', async () => {
    renderCards(buildTradeLink(AT));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Open in Q-Mintership Explorer',
      })
    );
    expect(openApp).toHaveBeenCalledWith(explorerAccountLink(AT));
  });

  it('opens a transaction in Q-Mintership Explorer, not its Torq page', async () => {
    renderCards(buildTransactionLink(SIG.buy));
    const button = await screen.findByRole('button', {
      name: 'Open in Q-Mintership Explorer',
    });
    expect(button).toHaveAttribute(
      'data-chain-explorer',
      explorerTxLink(SIG.buy)
    );
    fireEvent.click(button);
    expect(openApp).toHaveBeenCalledWith(explorerTxLink(SIG.buy));
  });

  it('shows a name bought, with its price, buyer and seller', async () => {
    renderCards(buildTransactionLink(SIG.buy));
    expect(await screen.findByText('Name bought')).toBeInTheDocument();
    expect(screen.getByText('CodeRedDewGirl')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(await screen.findByText('Bram')).toBeInTheDocument();
    expect(await screen.findByText('Sally')).toBeInTheDocument();
  });

  it('shows a name listed for sale as sold once its owner changes', async () => {
    renderCards(buildTransactionLink(SIG.sell));
    expect(await screen.findByText('Name for sale')).toBeInTheDocument();
    expect(await screen.findByText('Sold')).toBeInTheDocument();
  });

  it('shows a payment, with the viewer as You, while it waits for a block', async () => {
    renderCards(buildTransactionLink(SIG.pay));
    expect(await screen.findByText('Payment')).toBeInTheDocument();
    expect(screen.getByText('193')).toBeInTheDocument();
    expect(await screen.findByText('You')).toBeInTheDocument();
    expect(await screen.findByText('Bram')).toBeInTheDocument();
    expect(screen.getByText('Waiting for a block')).toBeInTheDocument();
  });

  it('never shows a chat', async () => {
    renderCards(buildTransactionLink(SIG.chat));
    expect(
      await screen.findByText("A private message. Torq doesn't show these.")
    ).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });

  it('says when the node does not know the transaction yet', async () => {
    renderCards(buildTransactionLink(SIG.gone));
    expect(
      await screen.findByText(/isn't on your node yet/)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Try again' })
    ).toBeInTheDocument();
  });

  it("opens the transaction's page from a post", async () => {
    renderCards(buildTransactionLink(SIG.buy));
    fireEvent.click(await screen.findByText('Name bought'));
    expect(screen.getByTestId('where')).toHaveTextContent(`/tx/${SIG.buy}`);
  });

  it('stays put in the composer, where the card can be dismissed', async () => {
    const onDismiss = vi.fn();
    const link = buildTransactionLink(SIG.buy);
    renderCards(link, onDismiss);
    fireEvent.click(await screen.findByText('Name bought'));
    expect(screen.getByTestId('where')).toHaveTextContent('/');
    expect(screen.getByTestId('where')).not.toHaveTextContent('/tx/');
    fireEvent.click(
      screen.getByRole('button', {
        name: 'This removes the card. The link stays in your text.',
      })
    );
    expect(onDismiss).toHaveBeenCalledWith(link);
  });

  it('shows no card for a link the author kept plain', () => {
    const link = buildTransactionLink(SIG.buy);
    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <ChainEmbeds source={link} plainLinks={[link]} />
      </ThemeProvider>
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('chain links in posts', () => {
  it('are cards, in the order written, and leave the text', () => {
    const tx = buildTransactionLink(SIG.buy);
    const trade = buildTradeLink(AT);
    const text = `Got a name ${tx}\n\nand QORT ${trade}`;
    expect(cardEmbedUrls(text)).toEqual([tx, trade]);
    expect(visiblePostText(text)).toBe('Got a name\n\nand QORT');
    expect(visiblePostText(text, { plainLinks: [tx] })).toBe(
      `Got a name ${tx}\n\nand QORT`
    );
  });
});

describe('chain page', () => {
  beforeEach(() => {
    resetChainCache();
    stubNode();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists the transaction's fields, without its long ones", async () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter>
          <ChainPage
            link={parseChainLink(buildTransactionLink(SIG.deploy))!}
            onBack={vi.fn()}
          />
        </MemoryRouter>
      </ThemeProvider>
    );
    expect(await screen.findByText('Transaction')).toBeInTheDocument();
    expect(await screen.findByText('AT address')).toBeInTheDocument();
    expect(screen.getAllByText(AT).length).toBeGreaterThan(0);
    expect(screen.queryByText('LONG')).not.toBeInTheDocument();
    // The card on its own page doesn't open the page again.
    expect(await screen.findByText('Completed')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it("shows nothing of a chat's fields", async () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter>
          <ChainPage
            link={parseChainLink(buildTransactionLink(SIG.chat))!}
            onBack={vi.fn()}
          />
        </MemoryRouter>
      </ThemeProvider>
    );
    expect(
      await screen.findByText("A private message. Torq doesn't show these.")
    ).toBeInTheDocument();
    expect(screen.queryByText('Recipient')).not.toBeInTheDocument();
  });
});
