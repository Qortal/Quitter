/**
 * The parts every chain card is built from: the frame, its header and
 * footer, rows, amounts and the people in them.
 */
import { type ReactNode } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import TravelExploreRoundedIcon from '@mui/icons-material/TravelExploreRounded';
import { showSuccess, useGlobal } from 'qapp-core';
import { QortalAvatar } from '../QortalAvatar';
import { EmbedDismissButton } from '../EmbedDismissButton';
import { embedFill } from '../../styles/theme/theme';
import { copyToClipboard } from '../../utils/clipboard';
import { showFailure } from '../../utils/showFailure';
import { explorerTxLink } from '../../utils/qmintershipLinks';
import { openQortalLink } from '../qappCardParts';
import { useChainLookup } from '../../hooks/useChainLookup';
import {
  formatAmount,
  loadPrimaryName,
  shortAddress,
  type ChainTx,
} from '../../utils/chainTx';
import {
  formatDay,
  openProfile,
  pressGuards,
  stopPress,
  toneColor,
  useNavigateIfRouted,
  type CardActions,
  type Tone,
} from './cardHelpers';

export function StatusChip({ text, tone }: { text: string; tone: Tone }) {
  const theme = useTheme();
  const color = toneColor(tone, theme);
  return (
    <Box
      component="span"
      data-chain-status={tone}
      sx={{
        border: '1px solid',
        borderColor: color,
        borderRadius: '999px',
        color,
        flexShrink: 0,
        fontSize: 11.5,
        fontWeight: 700,
        letterSpacing: '0.02em',
        lineHeight: 1,
        px: 1,
        py: 0.5,
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </Box>
  );
}

export function CardShell({
  accent,
  onOpen,
  onDismiss,
  children,
  kind,
}: CardActions & { accent: string; children: ReactNode; kind: string }) {
  const theme = useTheme();
  return (
    <Box
      data-post-control=""
      data-chain-card={kind}
      role={onOpen ? 'link' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onClick={(event) => {
        event.stopPropagation();
        onOpen?.();
      }}
      onKeyDown={(event) => {
        if (onOpen && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onOpen();
        }
      }}
      {...pressGuards}
      sx={{
        bgcolor: 'background.paper',
        backgroundImage: embedFill(theme),
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: '3px solid',
        borderLeftColor: accent,
        borderRadius: '8px',
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 6px 15px rgba(0,0,0,0.18)'
            : '0 4px 12px rgba(0,0,0,0.08)',
        boxSizing: 'border-box',
        cursor: onOpen ? 'pointer' : 'default',
        mt: 1,
        overflow: 'hidden',
        position: 'relative',
        width: 'min(510px, 100%)',
      }}
    >
      {onDismiss ? <EmbedDismissButton onDismiss={onDismiss} /> : null}
      {children}
    </Box>
  );
}

export function CardHeader({
  label,
  status,
  dismissible,
}: {
  label: string;
  status?: ReactNode;
  dismissible?: boolean;
}) {
  return (
    <Box
      sx={{
        alignItems: 'center',
        borderBottom: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        gap: 1,
        minHeight: 42,
        pl: { xs: 1.5, sm: 2.25 },
        pr: dismissible ? 5 : { xs: 1.5, sm: 2.25 },
      }}
    >
      <Typography
        component="span"
        sx={{
          color: 'text.secondary',
          flex: 1,
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: '0.1em',
          minWidth: 0,
          textTransform: 'uppercase',
        }}
      >
        {label}
      </Typography>
      {status}
    </Box>
  );
}

export function CardBody({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        px: { xs: 1.5, sm: 2.25 },
        py: 1.5,
      }}
    >
      {children}
    </Box>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const copy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await copyToClipboard(value);
      showSuccess(`${label} copied`);
    } catch (error) {
      showFailure(error, "Couldn't copy it. Try again.", 'Copy');
    }
  };
  return (
    <Tooltip arrow title={`Copy ${label.toLowerCase()}`}>
      <IconButton
        aria-label={`Copy ${label.toLowerCase()}`}
        data-post-control=""
        onClick={(event) => void copy(event)}
        size="small"
        sx={{ color: 'text.secondary', ml: 'auto' }}
      >
        <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Tooltip>
  );
}

/** Opens what a card shows in Q-Mintership's Explorer, in a Hub tab. */
export function ExplorerButton({ url }: { url: string }) {
  return (
    <Tooltip arrow title="Open in Q-Mintership Explorer">
      <IconButton
        aria-label="Open in Q-Mintership Explorer"
        data-chain-explorer={url}
        data-post-control=""
        onClick={(event) => {
          event.stopPropagation();
          openQortalLink(url);
        }}
        size="small"
        sx={{ color: 'text.secondary' }}
      >
        <TravelExploreRoundedIcon sx={{ fontSize: 17 }} />
      </IconButton>
    </Tooltip>
  );
}

/** Where the card's proof sits: its block, or that it waits for one. */
export function CardFooter({
  tx,
  created,
  copy,
  text: given,
  explorer,
}: {
  tx?: ChainTx | null;
  created?: number;
  copy: { value: string; label: string };
  /** In place of what the transaction says. */
  text?: string;
  /** Q-Mintership Explorer's page for it; a transaction's own by default. */
  explorer?: string;
}) {
  const explorerUrl =
    explorer ?? (tx?.signature ? explorerTxLink(tx.signature) : '');
  let text = given || '';
  if (given) {
    // As given.
  } else if (tx) {
    text =
      typeof tx.blockHeight === 'number'
        ? `On chain · Block ${tx.blockHeight.toLocaleString()} · ${formatDay(tx.timestamp)}`
        : 'Waiting for a block';
  } else if (created) {
    text = `On chain · Offered ${formatDay(created)}`;
  }
  return (
    <Box
      sx={{
        alignItems: 'center',
        borderTop: '1px solid',
        borderColor: 'divider',
        color: 'text.secondary',
        display: 'flex',
        gap: 1,
        minHeight: 38,
        pl: { xs: 1.5, sm: 2.25 },
        pr: 0.75,
      }}
    >
      <Typography sx={{ fontSize: 12 }}>{text}</Typography>
      <CopyButton value={copy.value} label={copy.label} />
      {explorerUrl ? <ExplorerButton url={explorerUrl} /> : null}
    </Box>
  );
}

/** An account by its primary name, or "You". */
export function Person({
  address,
  actions,
}: {
  address: string;
  actions: CardActions;
}) {
  const { auth } = useGlobal();
  const lookup = useChainLookup(address, loadPrimaryName);
  const name = lookup.status === 'ready' ? lookup.value : '';
  const isViewer = Boolean(
    address && (auth as { address?: string } | null)?.address === address
  );
  if (lookup.status === 'loading') {
    return <Skeleton height={22} width={120} />;
  }
  if (!name) {
    return (
      <Tooltip arrow title={address}>
        <Typography
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: 13.5 }}
        >
          {isViewer ? 'You' : shortAddress(address)}
        </Typography>
      </Tooltip>
    );
  }
  return <NamedPerson name={name} actions={actions} you={isViewer} />;
}

/** A registered name, with its avatar, opening its profile. */
export function NamedPerson({
  name,
  actions,
  you = false,
}: {
  name: string;
  actions: CardActions;
  /** Reads "You": the reader's own account. */
  you?: boolean;
}) {
  const navigate = useNavigateIfRouted();
  return (
    <Box
      component={actions.editing ? 'span' : 'button'}
      type={actions.editing ? undefined : 'button'}
      data-post-control=""
      onClick={(event: React.MouseEvent) => {
        event.stopPropagation();
        if (!actions.editing) openProfile(name, actions.onUserClick, navigate);
      }}
      sx={{
        alignItems: 'center',
        background: 'none',
        border: 0,
        color: 'text.primary',
        cursor: actions.editing ? 'inherit' : 'pointer',
        display: 'inline-flex',
        font: 'inherit',
        gap: 0.75,
        maxWidth: '100%',
        minWidth: 0,
        p: 0,
        '&:hover .chain-person-name': { textDecoration: 'underline' },
      }}
    >
      <QortalAvatar
        name={name}
        alt=""
        revRing={false}
        lazy
        sx={{ fontSize: 11, height: 22, width: 22 }}
      />
      <Typography
        className="chain-person-name"
        component="span"
        noWrap
        sx={{ fontSize: 14, fontWeight: 600 }}
      >
        {you ? 'You' : name}
      </Typography>
    </Box>
  );
}

export function Row({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Box
      sx={{
        alignItems: 'center',
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: '64px minmax(0, 1fr)',
        minHeight: 24,
      }}
    >
      <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
        {label}
      </Typography>
      <Box sx={{ minWidth: 0 }}>{children}</Box>
    </Box>
  );
}

export function Amount({
  value,
  unit,
  color,
}: {
  value: string;
  unit: string;
  color?: string;
}) {
  return (
    <Box
      component="span"
      sx={{ alignItems: 'baseline', display: 'inline-flex', gap: 0.5 }}
    >
      <Typography
        component="span"
        sx={{ fontSize: 22, fontWeight: 750, lineHeight: 1.2 }}
      >
        {formatAmount(value)}
      </Typography>
      <Typography
        component="span"
        sx={{ color: color || 'text.secondary', fontSize: 13, fontWeight: 700 }}
      >
        {unit}
      </Typography>
    </Box>
  );
}

export function NameHero({
  name,
  actions,
}: {
  name: string;
  actions: CardActions;
}) {
  const navigate = useNavigateIfRouted();
  return (
    <Box
      component={actions.editing ? 'span' : 'button'}
      type={actions.editing ? undefined : 'button'}
      data-post-control=""
      onClick={(event: React.MouseEvent) => {
        event.stopPropagation();
        if (!actions.editing) openProfile(name, actions.onUserClick, navigate);
      }}
      sx={{
        alignItems: 'center',
        background: 'none',
        border: 0,
        color: 'text.primary',
        cursor: actions.editing ? 'inherit' : 'pointer',
        display: 'flex',
        font: 'inherit',
        gap: 1.25,
        minWidth: 0,
        p: 0,
        textAlign: 'left',
        '&:hover .chain-name-hero': { textDecoration: 'underline' },
      }}
    >
      <QortalAvatar
        name={name}
        alt=""
        lazy
        sx={{ fontSize: 18, fontWeight: 800, height: 44, width: 44 }}
      />
      <Typography
        className="chain-name-hero"
        component="span"
        noWrap
        sx={{ fontSize: 19, fontWeight: 700, minWidth: 0 }}
      >
        {name}
      </Typography>
    </Box>
  );
}

export function SkeletonCard() {
  return (
    <Box
      data-post-control=""
      data-chain-card="loading"
      {...pressGuards}
      onClick={stopPress}
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: '3px solid',
        borderLeftColor: 'divider',
        borderRadius: '8px',
        boxSizing: 'border-box',
        display: 'grid',
        gap: 0.75,
        mt: 1,
        p: 1.5,
        width: 'min(510px, 100%)',
      }}
    >
      <Skeleton height={12} width="34%" />
      <Skeleton height={30} width="62%" />
      <Skeleton height={18} width="48%" />
    </Box>
  );
}

export function Notice({
  children,
  onRetry,
  icon,
  kind,
}: {
  children: ReactNode;
  onRetry?: () => void;
  icon?: ReactNode;
  kind: string;
}) {
  return (
    <Box
      data-post-control=""
      data-chain-card={kind}
      {...pressGuards}
      onClick={stopPress}
      sx={{
        alignItems: 'center',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '8px',
        boxSizing: 'border-box',
        color: 'text.secondary',
        display: 'flex',
        gap: 1,
        mt: 1,
        px: 1.5,
        py: 1.1,
        width: 'min(510px, 100%)',
      }}
    >
      {icon}
      <Typography sx={{ flex: 1, fontSize: 13 }}>{children}</Typography>
      {onRetry ? (
        <Button
          onClick={(event) => {
            event.stopPropagation();
            onRetry();
          }}
          size="small"
          sx={{ flexShrink: 0, textTransform: 'none' }}
        >
          Try again
        </Button>
      ) : null}
    </Box>
  );
}

export function BuyButton({
  label,
  busy,
  onClick,
}: {
  label: string;
  busy: boolean;
  onClick: (event: React.MouseEvent) => void;
}) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
      <Button
        data-post-control=""
        data-chain-buy=""
        disabled={busy}
        onClick={onClick}
        variant="contained"
        sx={{
          borderRadius: '6px',
          fontSize: 13,
          fontWeight: 650,
          minHeight: 36,
          minWidth: 120,
          textTransform: 'none',
          width: { xs: '100%', sm: 'auto' },
        }}
      >
        {busy ? (
          <CircularProgress size={17} sx={{ color: 'inherit' }} />
        ) : (
          label
        )}
      </Button>
    </Box>
  );
}

/**
 * A dialog is a portal, but its clicks still bubble through the card and
 * the post under it, which would open them.
 */
export function DialogGuard({ children }: { children: ReactNode }) {
  return (
    <Box component="span" onClick={stopPress} {...pressGuards}>
      {children}
    </Box>
  );
}

/**
 * Another of Torq's cards inside a chain card. Its clicks stay in it, so
 * they never open the chain card's page as well.
 */
export function NestedCard({ children }: { children: ReactNode }) {
  return (
    <Box
      data-chain-nested=""
      onClick={stopPress}
      {...pressGuards}
      sx={{
        minWidth: 0,
        '& > *': { maxWidth: '100% !important' },
        '& > *:first-of-type': { mt: '0 !important' },
      }}
    >
      {children}
    </Box>
  );
}
