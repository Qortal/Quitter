import { Box, Typography, useTheme } from '@mui/material';
import { useChainLookup } from '../../hooks/useChainLookup';
import {
  loadAccountInfo,
  loadBlock,
  type BlockInfo,
} from '../../utils/chainLookups';
import {
  formatAmount,
  type ChainEmbed,
  type ChainTx,
} from '../../utils/chainTx';
import {
  CardBody,
  CardFooter,
  CardHeader,
  CardShell,
  Notice,
  Person,
  Row,
  SkeletonCard,
} from './cardParts';
import { formatDay, type CardActions } from './cardHelpers';
import { explorerBlockLink } from '../../utils/qmintershipLinks';

/** "Level 3 · 36,000 blocks minted" under a minter. */
function MinterLevel({ address }: { address: string }) {
  const lookup = useChainLookup(address, loadAccountInfo);
  if (lookup.status !== 'ready' || !lookup.value) return null;
  const { level, blocksMinted } = lookup.value;
  return (
    <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
      Level {level} · {blocksMinted.toLocaleString()} blocks minted
    </Typography>
  );
}

function PersonWithLevel({
  address,
  actions,
}: {
  address: string;
  actions: CardActions;
}) {
  return (
    <Box sx={{ display: 'grid', gap: 0.25, minWidth: 0 }}>
      <Person address={address} actions={actions} />
      <MinterLevel address={address} />
    </Box>
  );
}

/**
 * A reward share: someone's own minting key, a sponsor letting a new
 * minter mint, or one of those taken away.
 */
export function RewardShareCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<ChainEmbed, { kind: 'reward-share' }>;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  const percent = Number(embed.percent);
  const removed = percent < 0;
  const own = embed.minter === embed.recipient;
  const label = removed
    ? 'Reward share removed'
    : own
      ? 'Minting key'
      : 'Sponsorship';
  return (
    <CardShell
      kind="reward-share"
      accent={
        removed ? theme.palette.text.secondary : theme.palette.success.main
      }
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader label={label} dismissible={Boolean(actions.onDismiss)} />
      <CardBody>
        {own ? (
          <>
            <Row label="Minter">
              <PersonWithLevel address={embed.minter} actions={actions} />
            </Row>
            {removed ? null : (
              <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
                A key to mint with on a node.
              </Typography>
            )}
          </>
        ) : (
          <>
            <Row label="Sponsor">
              <Person address={embed.minter} actions={actions} />
            </Row>
            <Row label="Minter">
              <PersonWithLevel address={embed.recipient} actions={actions} />
            </Row>
            {removed || !Number.isFinite(percent) ? null : (
              <Row label="Share">
                <Typography sx={{ fontSize: 13.5 }}>
                  {formatAmount(embed.percent)}% of the rewards
                </Typography>
              </Row>
            )}
          </>
        )}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

function BlockBody({
  block,
  actions,
}: {
  block: BlockInfo;
  actions: CardActions;
}) {
  const theme = useTheme();
  const time = new Date(block.timestamp).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <CardShell
      kind="block"
      accent={theme.palette.primary.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader label="Block" dismissible={Boolean(actions.onDismiss)} />
      <CardBody>
        <Typography sx={{ fontSize: 22, fontWeight: 750, lineHeight: 1.2 }}>
          {block.height.toLocaleString()}
        </Typography>
        <Row label="Minter">
          <Box sx={{ display: 'grid', gap: 0.25, minWidth: 0 }}>
            <Person address={block.minter} actions={actions} />
            {block.minterLevel ? (
              <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
                Level {block.minterLevel}
              </Typography>
            ) : null}
          </Box>
        </Row>
        <Row label="Holds">
          <Typography sx={{ fontSize: 13.5 }}>
            {plural(block.transactions, 'transaction', 'transactions')}
            {block.atRuns
              ? ` · ${plural(block.atRuns, 'AT run', 'AT runs')}`
              : ''}
          </Typography>
        </Row>
        <Row label="Fees">
          <Typography sx={{ fontSize: 13.5 }}>
            {formatAmount(block.fees)} QORT
          </Typography>
        </Row>
      </CardBody>
      <CardFooter
        text={`On chain · ${formatDay(block.timestamp)}, ${time}`}
        copy={{ value: block.signature, label: 'Block signature' }}
        explorer={explorerBlockLink(block.height)}
      />
    </CardShell>
  );
}

/** A block, by its height or its signature. */
export function BlockCard({
  blockRef,
  actions,
}: {
  blockRef: string;
  actions: CardActions;
}) {
  const lookup = useChainLookup(blockRef, loadBlock);
  if (lookup.status === 'loading') return <SkeletonCard />;
  if (lookup.status === 'error') {
    return (
      <Notice kind="error" onRetry={lookup.retry}>
        Couldn&apos;t load this block.
      </Notice>
    );
  }
  if (!lookup.value) {
    return (
      <Notice kind="missing" onRetry={lookup.retry}>
        This block isn&apos;t on your node yet.
      </Notice>
    );
  }
  return <BlockBody block={lookup.value} actions={actions} />;
}
