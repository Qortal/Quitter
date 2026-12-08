import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

import { showError, showSuccess } from 'qapp-core';
import { ChainEmbeds } from '../../components/chain/ChainEmbed';
import { buildTradeLink, buildTransactionLink } from '../../utils/chainLinks';
import { resetChainCache } from '../../utils/chainTx';

const AT = 'AGmo2BGDfcaLYpgGfmFiy73QsMKQg5haG4';
const SELL_SIG =
  '5DVi3rtFiUVC9j7ZAaq7z9Z79wfqpdfHrAN5w5Tt9XG4z4tuG8vuFp4QF4dKwsWzkGsfknWMMzt3dXAUESWPAMGq';

/** QORT for one LTC, in 1e-8 units, as the node gives it. */
function qortPerLtc(ltcPerQort: number) {
  return Math.round((1 / ltcPerQort) * 1e8);
}

const node = {
  trade: {} as Record<string, unknown>,
  name: {} as Record<string, unknown>,
  /** null: the node can't say. */
  market: null as number | null,
};

function openOffer(fields: Record<string, unknown> = {}) {
  return {
    qortalAtAddress: AT,
    qortalCreator: 'Qseller',
    qortalPartnerAddress: '1111111111111111111111111',
    qortalPartnerReceivingAddress: '1111111111111111111111111',
    qortAmount: '10.00000000',
    expectedForeignAmount: '0.03485000',
    mode: 'OFFERING',
    foreignBlockchain: 'LITECOIN',
    creationTimestamp: 1796731711687,
    // The seller's trade bot said it is online.
    creatorPresenceExpiry: Date.now() + 15 * 60 * 1000,
    ...fields,
  };
}

function reply(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

let qortalRequest: ReturnType<typeof vi.fn>;
/** The post the card sits in: buying must not open it. */
const openPost = vi.fn();

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderCard(link: string) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="*"
            element={
              <div data-testid="post" onClick={openPost}>
                <ChainEmbeds source={link} />
                <Where />
              </div>
            }
          />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

beforeEach(() => {
  resetChainCache();
  vi.clearAllMocks();
  authState.current = { name: 'bob', address: 'Qbob' };
  node.trade = openOffer();
  node.market = qortPerLtc(0.0034);
  node.name = {
    name: 'CodeRedDewGirl',
    owner: 'Qseller',
    isForSale: true,
    salePrice: '5.00000000',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url === `/crosschain/trade/${AT}`) return reply(200, node.trade);
      if (url === '/crosschain/price/LITECOIN') {
        return node.market === null ? reply(500) : reply(200, node.market);
      }
      if (url === `/transactions/signature/${SELL_SIG}`) {
        return reply(200, {
          type: 'SELL_NAME',
          signature: SELL_SIG,
          blockHeight: 2821547,
          timestamp: 1796503788358,
          creatorAddress: 'Qseller',
          name: 'CodeRedDewGirl',
          amount: '5.00000000',
        });
      }
      if (url === '/names/CodeRedDewGirl') return reply(200, node.name);
      if (url.startsWith('/names/primary/')) return reply(404);
      return reply(404);
    })
  );
  qortalRequest = vi.fn(async () => ({ signature: 'done' }));
  vi.stubGlobal('qortalRequest', qortalRequest);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buying an open trade offer', () => {
  it('compares the price with recent trades and buys a fair one at once', async () => {
    renderCard(buildTradeLink(AT));
    expect(
      await screen.findByText('Recent trades: about 0.0034 LTC')
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Buy for 0.03485 LTC' })
    );

    await waitFor(() => expect(qortalRequest).toHaveBeenCalledTimes(1));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'CREATE_TRADE_BUY_ORDER',
      crosschainAtInfo: [{ qortalAtAddress: AT }],
      foreignBlockchain: 'LITECOIN',
    });
    await waitFor(() => expect(showSuccess).toHaveBeenCalled());
    // Buying opens neither the trade's page nor the post.
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
    expect(openPost).not.toHaveBeenCalled();
  });

  it('warns about a high price and buys only when asked again', async () => {
    node.market = qortPerLtc(0.0025);
    renderCard(buildTradeLink(AT));
    expect(
      await screen.findByText('39% above recent trades (about 0.0025 LTC)')
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Buy for 0.03485 LTC' })
    );
    expect(await screen.findByText('This price is high')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // It keeps its words while it fades out.
    expect(screen.queryByText('Check the price')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(qortalRequest).not.toHaveBeenCalled();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);

    fireEvent.click(
      screen.getByRole('button', { name: 'Buy for 0.03485 LTC' })
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Buy anyway' }));
    await waitFor(() => expect(qortalRequest).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
    expect(openPost).not.toHaveBeenCalled();
  });

  it('says how many times over a far too high price is', async () => {
    node.market = qortPerLtc(0.001);
    renderCard(buildTradeLink(AT));
    expect(
      await screen.findByText('3.5 times recent trades (about 0.001 LTC)')
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Buy for 0.03485 LTC' })
    );
    expect(
      await screen.findByText(
        'This offer asks 3.5 times as much per QORT as recent trades: 0.003485 LTC for 1 QORT, against about 0.001 LTC.'
      )
    ).toBeInTheDocument();
  });

  it('asks first while recent prices are unknown', async () => {
    node.market = null;
    renderCard(buildTradeLink(AT));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Buy for 0.03485 LTC' })
    );
    expect(await screen.findByText('Check the price')).toBeInTheDocument();
    expect(qortalRequest).not.toHaveBeenCalled();
  });

  it('stops when someone else took the offer in the meantime', async () => {
    renderCard(buildTradeLink(AT));
    await screen.findByText('Recent trades: about 0.0034 LTC');
    node.trade = openOffer({
      mode: 'TRADING',
      qortalPartnerReceivingAddress: 'Qother',
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Buy for 0.03485 LTC' })
    );

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Someone else is buying this offer.'
      )
    );
    expect(qortalRequest).not.toHaveBeenCalled();
    expect(await screen.findByText('In progress')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Buy for/ })
    ).not.toBeInTheDocument();
  });

  it("offers no Buy while the seller's trade bot is offline", async () => {
    node.trade = openOffer({ creatorPresenceExpiry: undefined });
    renderCard(buildTradeLink(AT));
    expect(
      await screen.findByText(
        "The seller's trade bot is offline, so this offer can't be bought right now."
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Open offer')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Buy for/ })
    ).not.toBeInTheDocument();
  });

  it('stops when the seller went offline in the meantime', async () => {
    renderCard(buildTradeLink(AT));
    await screen.findByText('Recent trades: about 0.0034 LTC');
    node.trade = openOffer({ creatorPresenceExpiry: undefined });

    fireEvent.click(
      screen.getByRole('button', { name: 'Buy for 0.03485 LTC' })
    );

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "The seller's trade bot is offline. Try again later."
      )
    );
    expect(qortalRequest).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/trade bot is offline, so/)
    ).toBeInTheDocument();
  });

  it('offers no Buy to the seller, or on a closed trade', async () => {
    authState.current = { name: 'sally', address: 'Qseller' };
    const first = renderCard(buildTradeLink(AT));
    expect(await screen.findByText('Open offer')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Buy for/ })
    ).not.toBeInTheDocument();
    first.unmount();

    resetChainCache();
    authState.current = { name: 'bob', address: 'Qbob' };
    node.trade = openOffer({
      mode: 'REDEEMED',
      qortalPartnerReceivingAddress: 'Qbuyer',
    });
    renderCard(buildTradeLink(AT));
    expect(await screen.findByText('Completed')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Buy for/ })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Recent trades/)).not.toBeInTheDocument();
  });

  it('offers no Buy in the composer', async () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <ChainEmbeds source={buildTradeLink(AT)} onDismiss={vi.fn()} />
      </ThemeProvider>
    );
    expect(await screen.findByText('Open offer')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Buy for/ })
    ).not.toBeInTheDocument();
  });
});

describe('buying a name for sale', () => {
  it('buys it at the price the card shows', async () => {
    renderCard(buildTransactionLink(SELL_SIG));
    expect(await screen.findByText('For sale')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Buy for 5 QORT' }));

    await waitFor(() =>
      expect(qortalRequest).toHaveBeenCalledWith({
        action: 'BUY_NAME',
        nameForSale: 'CodeRedDewGirl',
      })
    );
    await waitFor(() =>
      expect(showSuccess).toHaveBeenCalledWith(
        "You bought CodeRedDewGirl. It's yours once the next block is in."
      )
    );
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it('stops when the price changed since the card showed it', async () => {
    renderCard(buildTransactionLink(SELL_SIG));
    await screen.findByRole('button', { name: 'Buy for 5 QORT' });
    node.name = { ...node.name, salePrice: '50.00000000' };

    fireEvent.click(screen.getByRole('button', { name: 'Buy for 5 QORT' }));

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith('The price is now 50 QORT.')
    );
    expect(qortalRequest).not.toHaveBeenCalled();
    expect(
      await screen.findByRole('button', { name: 'Buy for 50 QORT' })
    ).toBeInTheDocument();
  });

  it('shows Hub refusing quietly when the reader declines', async () => {
    qortalRequest.mockRejectedValueOnce(new Error('User declined request'));
    renderCard(buildTransactionLink(SELL_SIG));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Buy for 5 QORT' })
    );
    await waitFor(() => expect(qortalRequest).toHaveBeenCalled());
    expect(showError).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('offers no Buy for your own name', async () => {
    authState.current = { name: 'sally', address: 'Qseller' };
    renderCard(buildTransactionLink(SELL_SIG));
    expect(await screen.findByText('For sale')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Buy for/ })
    ).not.toBeInTheDocument();
  });
});
