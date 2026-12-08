import { styled } from '@mui/system';
import {
  Box,
  Button,
  ButtonBase,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { useNavigate } from 'react-router-dom';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import TravelExploreRoundedIcon from '@mui/icons-material/TravelExploreRounded';
import { pinnedHeaderFill } from '../../styles/theme/theme';
import { PHONE_LAYOUT_MEDIA, scrollAwayHeader } from '../../styles/scrollAway';
import { ScrollAwayHeader } from '../ScrollAwayHeader';
import { ChainLinkCard } from './ChainEmbed';
import { useChainLookup } from '../../hooks/useChainLookup';
import type { ChainLink } from '../../utils/chainLinks';
import { loadBlock, loadBlockTransactions } from '../../utils/chainLookups';
import { Person } from './cardParts';
import { openQortalLink } from '../qappCardParts';
import {
  explorerAccountLink,
  explorerBlockLink,
  explorerTxLink,
} from '../../utils/qmintershipLinks';
import {
  coinOf,
  describeTransaction,
  formatAmount,
  loadTrade,
  loadTransaction,
  tradeStateLabel,
  transactionTypeLabel,
  type ChainTx,
  type TradeInfo,
} from '../../utils/chainTx';

const PageContainer = styled('div')(() => ({
  width: '100%',
  maxWidth: '600px',
  margin: '0 auto',
  minHeight: 'var(--torq-page-min-height)',
  position: 'relative',
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
}));

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  ...pinnedHeaderFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2.5),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  ...scrollAwayHeader(PHONE_LAYOUT_MEDIA),
}));

/** Fields too long or too private to list. */
const HIDDEN_FIELDS = new Set(['creationBytes', 'data', 'secret']);
const BLOCK_TRANSACTIONS_SHOWN = 50;

const FIELD_LABELS: Record<string, string> = {
  aTAddress: 'AT address',
  atAddress: 'AT address',
  aTType: 'AT type',
  blockHeight: 'Block',
  creatorAddress: 'Creator',
  txGroupId: 'Group',
};

function fieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function fieldValue(key: string, value: unknown): string {
  if (key === 'timestamp' && typeof value === 'number') {
    return new Date(value).toLocaleString();
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function DetailsList({ rows }: { rows: Array<[string, string]> }) {
  return (
    <Box
      component="dl"
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '8px',
        display: 'grid',
        gap: 0,
        m: 0,
        mt: 2,
        overflow: 'hidden',
      }}
    >
      {rows.map(([label, value], index) => (
        <Box
          key={label}
          sx={{
            borderTop: index ? '1px solid' : 0,
            borderColor: 'divider',
            display: 'grid',
            gap: { xs: 0.25, sm: 1.5 },
            gridTemplateColumns: { xs: '1fr', sm: '150px minmax(0, 1fr)' },
            px: 1.5,
            py: 1,
          }}
        >
          <Typography
            component="dt"
            sx={{ color: 'text.secondary', fontSize: 12.5 }}
          >
            {label}
          </Typography>
          <Typography
            component="dd"
            sx={{
              fontFamily: 'monospace',
              fontSize: 12.5,
              m: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function transactionRows(tx: ChainTx): Array<[string, string]> {
  return Object.entries(tx)
    .filter(
      ([key, value]) =>
        !HIDDEN_FIELDS.has(key) &&
        value !== null &&
        value !== undefined &&
        value !== ''
    )
    .map(([key, value]) => [fieldLabel(key), fieldValue(key, value)]);
}

function tradeRows(trade: TradeInfo): Array<[string, string]> {
  const coin = coinOf(trade.blockchain);
  const rows: Array<[string, string]> = [
    ['State', tradeStateLabel(trade.mode)],
    ['QORT', formatAmount(trade.qortAmount)],
    [coin, formatAmount(trade.foreignAmount)],
    ['Seller', trade.seller],
  ];
  if (trade.buyer) rows.push(['Buyer', trade.buyer]);
  rows.push(['Trade address', trade.atAddress]);
  if (trade.created) {
    rows.push(['Offered', new Date(trade.created).toLocaleString()]);
  }
  return rows;
}

function TransactionDetails({ signature }: { signature: string }) {
  const lookup = useChainLookup(signature, loadTransaction);
  if (lookup.status !== 'ready' || !lookup.value) return null;
  // A message's details are its own business.
  if (describeTransaction(lookup.value).kind === 'private') return null;
  return <DetailsList rows={transactionRows(lookup.value)} />;
}

function TradeDetails({ atAddress }: { atAddress: string }) {
  const lookup = useChainLookup(atAddress, loadTrade);
  if (lookup.status !== 'ready' || !lookup.value) return null;
  return <DetailsList rows={tradeRows(lookup.value)} />;
}

/** What a block holds, each one opening its own page. */
function BlockTransactions({
  blockRef,
  onUserClick,
}: {
  blockRef: string;
  onUserClick?: (name: string) => void;
}) {
  const navigate = useNavigate();
  const block = useChainLookup(blockRef, loadBlock);
  const signature =
    block.status === 'ready' && block.value ? block.value.signature : '';
  const lookup = useChainLookup(signature, loadBlockTransactions);
  if (!signature) return null;
  if (lookup.status === 'loading') {
    return <Skeleton height={120} variant="rounded" sx={{ mt: 2 }} />;
  }
  if (lookup.status !== 'ready' || !lookup.value.length) return null;
  const shown = lookup.value.slice(0, BLOCK_TRANSACTIONS_SHOWN);
  const hidden = lookup.value.length - shown.length;
  return (
    <Box
      data-testid="block-transactions"
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '8px',
        mt: 2,
        overflow: 'hidden',
      }}
    >
      {shown.map((tx, index) => {
        // A chat's sender stays out of the list, as its card does.
        const isPrivate = describeTransaction(tx).kind === 'private';
        return (
          <ButtonBase
            key={tx.signature}
            disabled={isPrivate}
            onClick={() => navigate(`/tx/${tx.signature}`)}
            sx={{
              alignItems: 'center',
              borderTop: index ? '1px solid' : 0,
              borderColor: 'divider',
              display: 'flex',
              gap: 1.5,
              justifyContent: 'flex-start',
              minHeight: 44,
              px: 1.5,
              textAlign: 'left',
              width: '100%',
            }}
          >
            <Typography sx={{ flexShrink: 0, fontSize: 13.5, fontWeight: 600 }}>
              {isPrivate ? 'Private message' : transactionTypeLabel(tx.type)}
            </Typography>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              {!isPrivate && tx.creatorAddress ? (
                <Person address={tx.creatorAddress} actions={{ onUserClick }} />
              ) : null}
            </Box>
            {isPrivate ? null : (
              <ChevronRightRoundedIcon
                sx={{ color: 'text.secondary', fontSize: 20 }}
              />
            )}
          </ButtonBase>
        );
      })}
      {hidden > 0 ? (
        <Typography
          sx={{
            borderTop: '1px solid',
            borderColor: 'divider',
            color: 'text.secondary',
            fontSize: 12.5,
            px: 1.5,
            py: 1,
          }}
        >
          and {hidden} more
        </Typography>
      ) : null}
    </Box>
  );
}

const PAGE_TITLES: Record<ChainLink['kind'], string> = {
  tx: 'Transaction',
  trade: 'Trade',
  block: 'Block',
};

function linkId(link: ChainLink): string {
  switch (link.kind) {
    case 'tx':
      return link.signature;
    case 'trade':
      return link.atAddress;
    default:
      return link.ref;
  }
}

/** Q-Mintership Explorer's page for the same thing, once it is known. */
function useExplorerUrl(link: ChainLink): string {
  const byHeight = link.kind === 'block' && /^\d+$/.test(link.ref);
  const block = useChainLookup(
    link.kind === 'block' && !byHeight ? link.ref : '',
    loadBlock
  );
  switch (link.kind) {
    case 'tx':
      return explorerTxLink(link.signature);
    case 'trade':
      return explorerAccountLink(link.atAddress);
    default:
      if (byHeight) return explorerBlockLink(Number(link.ref));
      return block.status === 'ready' && block.value
        ? explorerBlockLink(block.value.height)
        : '';
  }
}

/** A transaction's, a trade's or a block's own page. */
export function ChainPage({
  link,
  onBack,
  onUserClick,
}: {
  link: ChainLink;
  onBack: () => void;
  onUserClick?: (name: string) => void;
}) {
  const id = linkId(link);
  const explorerUrl = useExplorerUrl(link);
  return (
    <PageContainer data-testid="chain-page">
      <ScrollAwayHeader header={PageHeader}>
        <IconButton aria-label="Back" onClick={onBack} size="small">
          <ArrowBackIcon />
        </IconButton>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" fontWeight={700}>
            {PAGE_TITLES[link.kind]}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            component="p"
            sx={{ fontFamily: 'monospace' }}
          >
            {id}
          </Typography>
        </Box>
        {explorerUrl ? (
          <Tooltip arrow title="Open in Q-Mintership Explorer">
            <Button
              data-chain-explorer={explorerUrl}
              onClick={() => openQortalLink(explorerUrl)}
              size="small"
              startIcon={<TravelExploreRoundedIcon />}
              sx={{
                borderRadius: '10px',
                flexShrink: 0,
                fontWeight: 700,
                ml: 'auto',
                textTransform: 'none',
              }}
              variant="outlined"
            >
              Explorer
            </Button>
          </Tooltip>
        ) : null}
      </ScrollAwayHeader>
      <Box sx={{ px: 2, py: 1.5 }}>
        <Box sx={{ '& [data-chain-card]': { width: '100%' } }}>
          <ChainLinkCard link={link} onUserClick={onUserClick} standalone />
        </Box>
        <Typography sx={{ color: 'text.secondary', fontSize: 12.5, mt: 1.5 }}>
          Read straight from the Qortal chain, not from any post.
        </Typography>
        {link.kind === 'tx' ? (
          <TransactionDetails signature={link.signature} />
        ) : link.kind === 'trade' ? (
          <TradeDetails atAddress={link.atAddress} />
        ) : (
          <BlockTransactions blockRef={link.ref} onUserClick={onUserClick} />
        )}
      </Box>
    </PageContainer>
  );
}
