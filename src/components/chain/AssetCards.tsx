import { Box, Skeleton, Typography, useTheme } from '@mui/material';
import { RichQAppCard } from '../QAppRichCards';
import { useChainLookup } from '../../hooks/useChainLookup';
import {
  loadAssetOrder,
  loadQFundPage,
  type AssetOrderState,
  type QFundPage,
} from '../../utils/chainLookups';
import {
  formatAmount,
  type ChainEmbed,
  type ChainTx,
} from '../../utils/chainTx';
import type { RichQAppLink } from '../../utils/qappRichLinks';
import {
  Amount,
  CardBody,
  CardFooter,
  CardHeader,
  CardShell,
  NestedCard,
  Person,
  Row,
  StatusChip,
} from './cardParts';
import { toneColor, type CardActions, type Tone } from './cardHelpers';

const OPEN_ORDER_AGAIN_MS = 60 * 1000;

function assetLink(assetId: number): RichQAppLink {
  return {
    kind: 'qasset',
    url: `qortal://APP/Q-Assets/assetexplorer/${assetId}`,
    assetId,
    trade: false,
  };
}

function qfundLink(page: QFundPage): RichQAppLink {
  return {
    kind: 'qfund',
    url: `qortal://APP/Q-Fund/crowdfund/${encodeURIComponent(page.name)}/${encodeURIComponent(page.identifier)}`,
    name: page.name,
    identifier: page.identifier,
  };
}

export function AssetIssueCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<ChainEmbed, { kind: 'asset-issue' }>;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  return (
    <CardShell
      kind="asset-issue"
      accent={theme.palette.primary.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label="Asset issued"
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Row label="Issuer">
          <Person address={embed.issuer} actions={actions} />
        </Row>
        {embed.assetId ? (
          <NestedCard>
            <RichQAppCard link={assetLink(embed.assetId)} />
          </NestedCard>
        ) : (
          <Amount value={embed.quantity} unit={embed.name} />
        )}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

function orderAgain(order: AssetOrderState | null): number | null {
  return order && !order.isClosed ? OPEN_ORDER_AGAIN_MS : null;
}

function orderStatus(
  order: AssetOrderState | null
): { text: string; tone: Tone } | null {
  if (!order) return null;
  if (order.isFulfilled) return { text: 'Filled', tone: 'done' };
  if (order.isClosed) return { text: 'Cancelled', tone: 'muted' };
  if (Number(order.fulfilled) > 0) return { text: 'Part filled', tone: 'busy' };
  return { text: 'Open', tone: 'open' };
}

export function AssetOrderCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<ChainEmbed, { kind: 'asset-order' }>;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  const lookup = useChainLookup(embed.orderId, loadAssetOrder, orderAgain);
  const order = lookup.status === 'ready' ? lookup.value : null;
  const status = orderStatus(order);
  const part =
    order && !order.isFulfilled && Number(order.fulfilled) > 0
      ? `${formatAmount(order.fulfilled)} of ${formatAmount(order.amount)} filled`
      : '';
  // The card of the asset that isn't QORT.
  const shownAsset = embed.assetId || embed.otherAssetId;
  return (
    <CardShell
      kind="asset-order"
      accent={toneColor(status?.tone ?? 'open', theme)}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={embed.side === 'sell' ? 'Asset for sale' : 'Asset wanted'}
        status={
          status ? <StatusChip text={status.text} tone={status.tone} /> : null
        }
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Box>
          <Amount value={embed.amount} unit={embed.assetName} />
          <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>
            at {formatAmount(embed.price)} {embed.priceUnit} each
          </Typography>
          {part ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
              {part}
            </Typography>
          ) : null}
        </Box>
        <Row label={embed.side === 'sell' ? 'Seller' : 'Buyer'}>
          <Person address={embed.creator} actions={actions} />
        </Row>
        {shownAsset ? (
          <NestedCard>
            <RichQAppCard link={assetLink(shownAsset)} />
          </NestedCard>
        ) : null}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

/** A crowdfund's Q-Fund card, found from its AT. */
export function QFundPageCard({
  atAddress,
  deploy,
  missing,
}: {
  atAddress: string;
  deploy?: ChainTx;
  /** What shows when the page can't be found. */
  missing?: string;
}) {
  const lookup = useChainLookup(atAddress, (at) => loadQFundPage(at, deploy));
  if (lookup.status === 'loading') {
    return <Skeleton height={96} variant="rounded" />;
  }
  if (lookup.status === 'error' || !lookup.value) {
    return missing ? (
      <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
        {missing}
      </Typography>
    ) : null;
  }
  return (
    <NestedCard>
      <RichQAppCard link={qfundLink(lookup.value)} />
    </NestedCard>
  );
}

export function QFundCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<ChainEmbed, { kind: 'qfund' }>;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  return (
    <CardShell
      kind="qfund"
      accent={theme.palette.success.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label="Crowdfund started"
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Row label="Creator">
          <Person address={embed.creator} actions={actions} />
        </Row>
        <QFundPageCard
          atAddress={embed.atAddress}
          deploy={tx}
          missing="Its Q-Fund page isn't on your node yet."
        />
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}
