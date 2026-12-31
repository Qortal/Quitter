import { useMemo, useState, type ReactNode } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import { showError, showSuccess } from 'qapp-core';
import { showFailure } from '../../utils/showFailure';
import { isPlainQortalLink } from '../../utils/plainQortalLinks';
import { useChainLookup } from '../../hooks/useChainLookup';
import { ConfirmDialog } from '../ConfirmDialog';
import { loadQFundPage } from '../../utils/chainLookups';
import {
  AssetIssueCard,
  AssetOrderCard,
  QFundCard,
  QFundPageCard,
} from './AssetCards';
import { GroupChainCard } from './GroupChainCard';
import { BlockCard, RewardShareCard } from './MintingCards';
import { PollChainCard } from './PollCard';
import { PublishCard } from './PublishCard';
import {
  Amount,
  BuyButton,
  CardBody,
  CardFooter,
  CardHeader,
  CardShell,
  DialogGuard,
  NameHero,
  Notice,
  Person,
  Row,
  SkeletonCard,
  StatusChip,
} from './cardParts';
import {
  toneColor,
  useNavigateIfRouted,
  useViewerAddress,
  type CardActions,
  type Tone,
} from './cardHelpers';
import { buyNameForSale, buyTradeOffer } from '../../utils/chainBuy';
import { explorerAccountLink } from '../../utils/qmintershipLinks';
import {
  chainLinkPath,
  findChainLinks,
  isAtAddress,
  type ChainLink,
} from '../../utils/chainLinks';
import {
  HIGH_PRICE_PREMIUM,
  VERY_HIGH_PRICE_PREMIUM,
  coinOf,
  describeTransaction,
  formatAmount,
  isSellerOnline,
  loadMarketPrice,
  loadNameState,
  nameSaleChange,
  pricePremium,
  tradeChange,
  loadTrade,
  loadTransaction,
  tradePrice,
  tradeStateLabel,
  transactionTypeLabel,
  type ChainEmbed,
  type ChainTx,
  type NameState,
  type TradeInfo,
  type TradeMode,
} from '../../utils/chainTx';

/** How soon a card looks again at what can still change. */
const PENDING_TX_AGAIN_MS = 21 * 1000;
const MISSING_TX_AGAIN_MS = 30 * 1000;
const MISSING_TX_LOOKS = 10;
const LIVE_TRADE_AGAIN_MS = 60 * 1000;
const NAME_STATE_AGAIN_MS = 60 * 1000;

const COIN_COLORS: Record<string, string> = {
  BTC: '#F7931A',
  LTC: '#345D9D',
  DOGE: '#C2A633',
  DGB: '#0066CC',
  RVN: '#384182',
  ARRR: '#C5A572',
};

const TRADE_TONES: Record<TradeMode, Tone> = {
  OFFERING: 'open',
  TRADING: 'busy',
  REDEEMED: 'done',
  REFUNDED: 'muted',
  CANCELLED: 'muted',
};

function txAgain(tx: ChainTx | null, looks: number): number | null {
  if (!tx) return looks < MISSING_TX_LOOKS ? MISSING_TX_AGAIN_MS : null;
  return typeof tx.blockHeight === 'number' ? null : PENDING_TX_AGAIN_MS;
}

function tradeAgain(trade: TradeInfo | null): number | null {
  return trade && (trade.mode === 'OFFERING' || trade.mode === 'TRADING')
    ? LIVE_TRADE_AGAIN_MS
    : null;
}

function nameStateAgain(): number {
  return NAME_STATE_AGAIN_MS;
}

function percent(value: number): string {
  return `${Math.round(Math.abs(value) * 100)}%`;
}

/** How far above recent trades: a percentage, or times over past double. */
function howHigh(premium: number): { above: string; asMuch: string } {
  if (premium < 1) {
    return {
      above: `${percent(premium)} above`,
      asMuch: `${percent(premium)} more per QORT than`,
    };
  }
  const times = premium + 1;
  const shown =
    times < 10
      ? String(Number(times.toFixed(1)))
      : Math.round(times).toLocaleString('en-US');
  return {
    above: `${shown} times`,
    asMuch: `${shown} times as much per QORT as`,
  };
}

/** Recent trades are an average: four figures are plenty. */
function roughAmount(value: number): string {
  return formatAmount(Number(value.toPrecision(4)).toFixed(8));
}

/** The offer's price against recent completed trades. */
function MarketLine({
  trade,
  marketPrice,
}: {
  trade: TradeInfo;
  marketPrice: number | null;
}) {
  const coin = coinOf(trade.blockchain);
  const premium = pricePremium(trade, marketPrice);
  if (premium === null || !marketPrice) return null;
  const market = roughAmount(marketPrice);
  if (premium >= HIGH_PRICE_PREMIUM) {
    return (
      <Typography
        data-chain-price-warning=""
        sx={{
          color:
            premium >= VERY_HIGH_PRICE_PREMIUM ? 'error.main' : 'warning.main',
          fontSize: 12.5,
          fontWeight: 650,
        }}
      >
        {howHigh(premium).above} recent trades (about {market} {coin})
      </Typography>
    );
  }
  return (
    <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
      Recent trades: about {market} {coin}
    </Typography>
  );
}

function TradeBuy({
  trade,
  marketPrice,
  onRefresh,
}: {
  trade: TradeInfo;
  marketPrice: number | null;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // What the dialog says stays while it fades out after a choice.
  const [pending, setPending] = useState<{
    trade: TradeInfo;
    message: string;
    high: boolean;
  } | null>(null);
  const [asking, setAsking] = useState(false);
  const coin = coinOf(trade.blockchain);

  const buy = async (offer: TradeInfo) => {
    setBusy(true);
    try {
      await buyTradeOffer(offer);
      showSuccess(
        "Trade started. Hub's trade bot finishes it, which can take a few minutes."
      );
    } catch (error) {
      showFailure(
        error,
        `Couldn't start this trade. Check your ${coin} wallet in Hub.`,
        'Buy trade offer'
      );
    } finally {
      setBusy(false);
      onRefresh();
    }
  };

  const start = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    let offer: TradeInfo | null = null;
    try {
      const now = await loadTrade(trade.atAddress, { fresh: true });
      const problem = tradeChange(trade, now);
      if (problem || !now) {
        showError(problem || 'This offer has closed.');
        onRefresh();
        return;
      }
      offer = now;
    } catch (error) {
      showFailure(error, "Couldn't check this offer. Try again.", 'Buy trade');
      return;
    } finally {
      setBusy(false);
    }
    const premium = pricePremium(offer, marketPrice);
    const price = `${tradePrice(offer)} ${coin}`;
    if (premium === null) {
      setAsking(true);
      setPending({
        trade: offer,
        high: false,
        message: `Torq doesn't have recent ${coin} trade prices yet, so it can't tell whether ${price} for 1 QORT is fair. Hub shows the full amounts and fees next.`,
      });
      return;
    }
    if (premium >= HIGH_PRICE_PREMIUM) {
      setAsking(true);
      setPending({
        trade: offer,
        high: true,
        message: `This offer asks ${howHigh(premium).asMuch} recent trades: ${price} for 1 QORT, against about ${roughAmount(marketPrice ?? 0)} ${coin}.`,
      });
      return;
    }
    await buy(offer);
  };

  return (
    <>
      <BuyButton
        label={`Buy for ${formatAmount(trade.foreignAmount)} ${coin}`}
        busy={busy}
        onClick={(event) => void start(event)}
      />
      <DialogGuard>
        <ConfirmDialog
          open={asking}
          title={pending?.high ? 'This price is high' : 'Check the price'}
          message={pending?.message ?? ''}
          confirmText="Buy anyway"
          confirmColor={pending?.high ? 'error' : 'primary'}
          initialFocus="cancel"
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            if (pending) void buy(pending.trade);
          }}
        />
      </DialogGuard>
    </>
  );
}

function TradeCard({
  trade,
  tx,
  actions,
  onRefresh,
}: {
  trade: TradeInfo;
  tx?: ChainTx | null;
  actions: CardActions;
  onRefresh: () => void;
}) {
  const theme = useTheme();
  const viewer = useViewerAddress();
  const coin = coinOf(trade.blockchain);
  const price = tradePrice(trade);
  const tone = TRADE_TONES[trade.mode];
  const open = trade.mode === 'OFFERING';
  // Only an open offer is compared, and the node can take a minute.
  const market = useChainLookup(open ? trade.blockchain : '', loadMarketPrice);
  const marketPrice = market.status === 'ready' ? market.value : null;
  const sellerOnline = open && isSellerOnline(trade);
  const canBuy =
    sellerOnline &&
    !actions.editing &&
    Boolean(viewer) &&
    viewer !== trade.seller;
  return (
    <CardShell
      kind="trade"
      accent={toneColor(tone, theme)}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={`QORT ⇄ ${coin} trade`}
        status={<StatusChip text={tradeStateLabel(trade.mode)} tone={tone} />}
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Box
          sx={{
            alignItems: 'center',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Amount value={trade.qortAmount} unit="QORT" />
          <SwapHorizRoundedIcon
            aria-label="for"
            sx={{ color: 'text.secondary', fontSize: 22 }}
          />
          <Amount
            value={trade.foreignAmount}
            unit={coin}
            color={COIN_COLORS[coin]}
          />
        </Box>
        {price ? (
          <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
            1 QORT = {price} {coin}
          </Typography>
        ) : null}
        {open ? <MarketLine trade={trade} marketPrice={marketPrice} /> : null}
        {open && !sellerOnline ? (
          <Typography
            data-chain-seller-offline=""
            sx={{ color: 'text.secondary', fontSize: 12.5 }}
          >
            The seller&apos;s trade bot is offline, so this offer can&apos;t be
            bought right now.
          </Typography>
        ) : null}
        <Row label="Seller">
          <Person address={trade.seller} actions={actions} />
        </Row>
        {trade.buyer ? (
          <Row label="Buyer">
            <Person address={trade.buyer} actions={actions} />
          </Row>
        ) : null}
        {canBuy ? (
          <TradeBuy
            trade={trade}
            marketPrice={marketPrice}
            onRefresh={onRefresh}
          />
        ) : null}
      </CardBody>
      <CardFooter
        tx={tx}
        created={trade.created}
        copy={
          tx
            ? { value: tx.signature, label: 'Signature' }
            : { value: trade.atAddress, label: 'Trade address' }
        }
        explorer={explorerAccountLink(trade.atAddress)}
      />
    </CardShell>
  );
}

/** A trade by its AT, or what the transaction shows as when it runs none. */
function TradeLookupCard({
  atAddress,
  tx,
  fallback,
  actions,
}: {
  atAddress: string;
  tx?: ChainTx | null;
  fallback?: ChainEmbed;
  actions: CardActions;
}) {
  const lookup = useChainLookup(atAddress, loadTrade, tradeAgain);
  if (lookup.status === 'loading') return <SkeletonCard />;
  if (lookup.status === 'error') {
    return (
      <Notice kind="error" onRetry={lookup.retry}>
        Couldn&apos;t load this trade.
      </Notice>
    );
  }
  if (!lookup.value) {
    if (fallback && tx) {
      return <EmbedCard embed={fallback} tx={tx} actions={actions} />;
    }
    return (
      <Notice kind="missing">This address doesn&apos;t run a trade.</Notice>
    );
  }
  return (
    <TradeCard
      trade={lookup.value}
      tx={tx}
      actions={actions}
      onRefresh={lookup.refresh}
    />
  );
}

function nameSaleStatus(
  state: NameState | null,
  seller: string,
  amount: string
): { text: string; tone: Tone } | null {
  if (!state) return null;
  if (state.owner !== seller) return { text: 'Sold', tone: 'done' };
  if (!state.isForSale) return { text: 'Off sale', tone: 'muted' };
  if (formatAmount(state.salePrice) !== formatAmount(amount)) {
    return {
      text: `For sale at ${formatAmount(state.salePrice)} QORT`,
      tone: 'open',
    };
  }
  return { text: 'For sale', tone: 'open' };
}

function NameBuy({
  name,
  seller,
  price,
  onRefresh,
}: {
  name: string;
  seller: string;
  /** The live price, as the card shows it. */
  price: string;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const start = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const now = await loadNameState(name, { fresh: true });
      const problem = nameSaleChange(seller, price, now);
      if (problem) {
        showError(problem);
        return;
      }
      await buyNameForSale(name);
      showSuccess(`You bought ${name}. It's yours once the next block is in.`);
    } catch (error) {
      showFailure(error, `Couldn't buy ${name}. Try again.`, 'Buy name');
    } finally {
      setBusy(false);
      onRefresh();
    }
  };
  return (
    <BuyButton
      label={`Buy for ${formatAmount(price)} QORT`}
      busy={busy}
      onClick={(event) => void start(event)}
    />
  );
}

function NameCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<
    ChainEmbed,
    {
      kind:
        | 'name-register'
        | 'name-buy'
        | 'name-sell'
        | 'name-unlist'
        | 'name-update';
    }
  >;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  const viewer = useViewerAddress();
  // A listing shows whether the name is still for sale, at what price.
  const sale = useChainLookup(
    embed.kind === 'name-sell' ? embed.name : '',
    loadNameState,
    nameStateAgain
  );
  const saleState = sale.status === 'ready' ? sale.value : null;
  let label = 'Name';
  let status: ReactNode = null;
  let heroName = embed.name;
  let rows: ReactNode = null;
  switch (embed.kind) {
    case 'name-register':
      label = 'Name registered';
      rows = (
        <Row label="Owner">
          <Person address={embed.owner} actions={actions} />
        </Row>
      );
      break;
    case 'name-buy':
      label = 'Name bought';
      rows = (
        <>
          <Row label="Price">
            <Amount value={embed.amount} unit="QORT" />
          </Row>
          <Row label="Buyer">
            <Person address={embed.buyer} actions={actions} />
          </Row>
          {embed.seller ? (
            <Row label="Seller">
              <Person address={embed.seller} actions={actions} />
            </Row>
          ) : null}
        </>
      );
      break;
    case 'name-sell':
      label = 'Name for sale';
      {
        const saleStatus = nameSaleStatus(
          saleState,
          embed.seller,
          embed.amount
        );
        status = saleStatus ? (
          <StatusChip text={saleStatus.text} tone={saleStatus.tone} />
        ) : null;
        const canBuy =
          saleState !== null &&
          saleState.isForSale &&
          saleState.owner === embed.seller &&
          !actions.editing &&
          Boolean(viewer) &&
          viewer !== saleState.owner;
        rows = (
          <>
            <Row label="Price">
              <Amount value={embed.amount} unit="QORT" />
            </Row>
            <Row label="Seller">
              <Person address={embed.seller} actions={actions} />
            </Row>
            {canBuy ? (
              <NameBuy
                name={embed.name}
                seller={embed.seller}
                price={saleState.salePrice}
                onRefresh={sale.refresh}
              />
            ) : null}
          </>
        );
      }
      break;
    case 'name-unlist':
      label = 'Name taken off sale';
      rows = (
        <Row label="Owner">
          <Person address={embed.owner} actions={actions} />
        </Row>
      );
      break;
    case 'name-update':
      if (embed.newName) {
        label = 'Name changed';
        heroName = embed.newName;
        rows = (
          <Row label="Was">
            <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
              {embed.name}
            </Typography>
          </Row>
        );
      } else {
        label = 'Name updated';
        rows = (
          <Row label="Owner">
            <Person address={embed.owner} actions={actions} />
          </Row>
        );
      }
      break;
  }
  return (
    <CardShell
      kind={embed.kind}
      accent={theme.palette.primary.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={label}
        status={status}
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <NameHero name={heroName} actions={actions} />
        {rows}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

const PAYMENTS_SHOWN = 5;

function PaymentCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<ChainEmbed, { kind: 'payment' }>;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  const [first] = embed.payments;
  const single = embed.payments.length === 1;
  const hidden = embed.payments.length - PAYMENTS_SHOWN;
  // A gift to a crowdfund goes to its AT.
  const fundAt = single && isAtAddress(first.recipient) ? first.recipient : '';
  const fund = useChainLookup(fundAt, loadQFundPage);
  const isGift = fund.status === 'ready' && Boolean(fund.value);
  return (
    <CardShell
      kind="payment"
      accent={theme.palette.success.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={
          isGift
            ? 'Crowdfund gift'
            : first.asset === 'QORT'
              ? 'Payment'
              : 'Asset sent'
        }
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        {single ? <Amount value={first.amount} unit={first.asset} /> : null}
        <Row label="From">
          <Person address={embed.sender} actions={actions} />
        </Row>
        {isGift ? <QFundPageCard atAddress={fundAt} /> : null}
        {(isGift ? [] : embed.payments.slice(0, PAYMENTS_SHOWN)).map(
          (payment, index) => (
            <Row key={`${payment.recipient}:${index}`} label="To">
              <Box
                sx={{
                  alignItems: 'center',
                  display: 'flex',
                  gap: 1,
                  justifyContent: 'space-between',
                  minWidth: 0,
                }}
              >
                <Person address={payment.recipient} actions={actions} />
                {single ? null : (
                  <Typography
                    sx={{ flexShrink: 0, fontSize: 13.5, fontWeight: 700 }}
                  >
                    {formatAmount(payment.amount)} {payment.asset}
                  </Typography>
                )}
              </Box>
            </Row>
          )
        )}
        {hidden > 0 ? (
          <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
            and {hidden} more
          </Typography>
        ) : null}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

function OtherCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<ChainEmbed, { kind: 'other' }>;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  return (
    <CardShell
      kind="other"
      accent={theme.palette.divider}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={transactionTypeLabel(embed.type)}
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        {embed.creator ? (
          <Row label="By">
            <Person address={embed.creator} actions={actions} />
          </Row>
        ) : null}
        {tx.fee ? (
          <Row label="Fee">
            <Typography sx={{ fontSize: 13.5 }}>
              {formatAmount(tx.fee)} QORT
            </Typography>
          </Row>
        ) : null}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

function PrivateNotice() {
  return (
    <Notice kind="private" icon={<LockRoundedIcon sx={{ fontSize: 18 }} />}>
      A private message. Torq doesn&apos;t show these.
    </Notice>
  );
}

function EmbedCard({
  embed,
  tx,
  actions,
}: {
  embed: ChainEmbed;
  tx: ChainTx;
  actions: CardActions;
}) {
  switch (embed.kind) {
    case 'trade':
      return (
        <TradeLookupCard
          atAddress={embed.atAddress}
          tx={tx}
          fallback={embed.fallback}
          actions={actions}
        />
      );
    case 'private':
      return <PrivateNotice />;
    case 'payment':
      return <PaymentCard embed={embed} tx={tx} actions={actions} />;
    case 'other':
      return <OtherCard embed={embed} tx={tx} actions={actions} />;
    case 'group':
      return <GroupChainCard embed={embed} tx={tx} actions={actions} />;
    case 'asset-issue':
      return <AssetIssueCard embed={embed} tx={tx} actions={actions} />;
    case 'asset-order':
      return <AssetOrderCard embed={embed} tx={tx} actions={actions} />;
    case 'qfund':
      return <QFundCard embed={embed} tx={tx} actions={actions} />;
    case 'poll':
      return <PollChainCard embed={embed} tx={tx} actions={actions} />;
    case 'reward-share':
      return <RewardShareCard embed={embed} tx={tx} actions={actions} />;
    case 'publish':
      return <PublishCard embed={embed} tx={tx} actions={actions} />;
    default:
      return <NameCard embed={embed} tx={tx} actions={actions} />;
  }
}

function TransactionCard({
  signature,
  actions,
}: {
  signature: string;
  actions: CardActions;
}) {
  const lookup = useChainLookup(signature, loadTransaction, txAgain);
  if (lookup.status === 'loading') return <SkeletonCard />;
  if (lookup.status === 'error') {
    return (
      <Notice kind="error" onRetry={lookup.retry}>
        Couldn&apos;t load this transaction.
      </Notice>
    );
  }
  if (!lookup.value) {
    return (
      <Notice kind="missing" onRetry={lookup.retry}>
        This transaction isn&apos;t on your node yet. A new one can take a
        minute to arrive.
      </Notice>
    );
  }
  return (
    <EmbedCard
      embed={describeTransaction(lookup.value)}
      tx={lookup.value}
      actions={actions}
    />
  );
}

/** The card for one chain link. */
export function ChainLinkCard({
  link,
  onDismiss,
  onUserClick,
  standalone = false,
}: {
  link: ChainLink;
  onDismiss?: () => void;
  onUserClick?: (name: string) => void;
  /** On the link's own page, where the card doesn't open it again. */
  standalone?: boolean;
}) {
  const navigate = useNavigateIfRouted();
  const path = chainLinkPath(link);
  // A card that can be dismissed is in the composer.
  const editing = !standalone && Boolean(onDismiss);
  const onOpen = useMemo(
    () =>
      standalone || editing || !navigate ? undefined : () => navigate(path),
    [editing, navigate, path, standalone]
  );
  const actions: CardActions = { onOpen, onDismiss, onUserClick, editing };
  switch (link.kind) {
    case 'tx':
      return <TransactionCard signature={link.signature} actions={actions} />;
    case 'trade':
      return <TradeLookupCard atAddress={link.atAddress} actions={actions} />;
    default:
      return <BlockCard blockRef={link.ref} actions={actions} />;
  }
}

/** Cards for the chain links in `source`, as CardEmbed asks for them. */
export function ChainEmbeds({
  source,
  plainLinks,
  onDismiss,
  onUserClick,
}: {
  source: string;
  plainLinks?: string[];
  onDismiss?: (url: string) => void;
  onUserClick?: (name: string) => void;
}) {
  const links = useMemo(
    () =>
      findChainLinks(source).filter(
        (link) => !isPlainQortalLink(link.url, plainLinks)
      ),
    [plainLinks, source]
  );
  if (!links.length) return null;
  return (
    <>
      {links.map((link) => (
        <ChainLinkCard
          key={link.url}
          link={link}
          onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
          onUserClick={onUserClick}
        />
      ))}
    </>
  );
}
