import { useState } from 'react';
import {
  Box,
  CircularProgress,
  Rating,
  Typography,
  useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { showSuccess, useGlobal } from 'qapp-core';
import { QortalAppEmbeds } from '../QortalAppEmbed';
import { useChainLookup } from '../../hooks/useChainLookup';
import { voteOnPoll } from '../../utils/chainBuy';
import {
  loadPoll,
  parseRatingPoll,
  ratingStars,
  type PollState,
} from '../../utils/chainLookups';
import type { ChainEmbed, ChainTx } from '../../utils/chainTx';
import { showFailure } from '../../utils/showFailure';
import {
  CardBody,
  CardFooter,
  CardHeader,
  CardShell,
  NestedCard,
  Person,
  Row,
} from './cardParts';
import type { CardActions } from './cardHelpers';

const POLL_AGAIN_MS = 60 * 1000;
const OPTIONS_SHOWN = 8;

type PollEmbed = Extract<ChainEmbed, { kind: 'poll' }>;

function pollAgain(): number {
  return POLL_AGAIN_MS;
}

/** A vote on, or the start of, one of Hub's app ratings. */
function RatingCard({
  embed,
  tx,
  actions,
  app,
}: {
  embed: PollEmbed;
  tx: ChainTx;
  actions: CardActions;
  app: { service: 'APP' | 'WEBSITE'; name: string };
}) {
  const theme = useTheme();
  const lookup = useChainLookup(embed.pollName, loadPoll, pollAgain);
  const options =
    lookup.status === 'ready' && lookup.value
      ? lookup.value.options
      : embed.options;
  // Hub starts a rating poll with its creator's own rating.
  const option =
    embed.vote !== null
      ? options[embed.vote]
      : embed.options.find((name) => name.startsWith('initialValue-'));
  const stars = ratingStars(option);
  return (
    <CardShell
      kind="rating"
      accent={theme.palette.warning.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={app.service === 'WEBSITE' ? 'Website rated' : 'App rated'}
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Row label="By">
          <Person address={embed.actor} actions={actions} />
        </Row>
        {stars !== null ? (
          <Row label="Rating">
            <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
              <Rating
                value={stars}
                readOnly
                size="small"
                aria-label={`${stars} of 5 stars`}
              />
              <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
                {stars} of 5
              </Typography>
            </Box>
          </Row>
        ) : null}
        <NestedCard>
          <QortalAppEmbeds
            source={`qortal://${app.service}/${encodeURIComponent(app.name)}`}
          />
        </NestedCard>
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

function OptionRow({
  text,
  count,
  share,
  chosen,
  busy,
  onVote,
}: {
  text: string;
  count: number | null;
  /** Of all the votes, 0 to 1. */
  share: number;
  chosen: boolean;
  busy: boolean;
  onVote?: (event: React.MouseEvent) => void;
}) {
  const theme = useTheme();
  return (
    <Box
      component={onVote ? 'button' : 'div'}
      type={onVote ? 'button' : undefined}
      data-post-control=""
      data-chain-poll-option=""
      aria-pressed={onVote ? chosen : undefined}
      onClick={(event: React.MouseEvent) => {
        event.stopPropagation();
        onVote?.(event);
      }}
      sx={{
        alignItems: 'center',
        background: 'none',
        border: '1px solid',
        borderColor: chosen ? 'primary.main' : 'divider',
        borderRadius: '6px',
        color: 'text.primary',
        cursor: onVote ? 'pointer' : 'default',
        display: 'flex',
        font: 'inherit',
        gap: 1,
        minHeight: 36,
        overflow: 'hidden',
        position: 'relative',
        px: 1.25,
        textAlign: 'left',
        width: '100%',
        '&:hover': onVote ? { borderColor: 'primary.main' } : undefined,
      }}
    >
      <Box
        aria-hidden
        sx={{
          bgcolor: alpha(theme.palette.primary.main, chosen ? 0.22 : 0.12),
          inset: 0,
          position: 'absolute',
          width: `${Math.round(share * 100)}%`,
        }}
      />
      <Typography
        component="span"
        sx={{
          flex: 1,
          fontSize: 13.5,
          fontWeight: chosen ? 700 : 500,
          minWidth: 0,
          overflowWrap: 'anywhere',
          position: 'relative',
        }}
      >
        {text}
      </Typography>
      {busy ? (
        <CircularProgress size={14} sx={{ position: 'relative' }} />
      ) : chosen ? (
        <CheckCircleRoundedIcon
          aria-label="Your vote"
          sx={{ color: 'primary.main', fontSize: 17, position: 'relative' }}
        />
      ) : null}
      {count !== null ? (
        <Typography
          component="span"
          sx={{
            color: 'text.secondary',
            flexShrink: 0,
            fontSize: 12.5,
            fontVariantNumeric: 'tabular-nums',
            position: 'relative',
          }}
        >
          {Math.round(share * 100)}% · {count}
        </Typography>
      ) : null}
    </Box>
  );
}

function votesText(total: number): string {
  return `${total.toLocaleString()} ${total === 1 ? 'vote' : 'votes'}`;
}

function PollOptions({
  embed,
  poll,
  actions,
  onVoted,
}: {
  embed: PollEmbed;
  poll: PollState | null;
  actions: CardActions;
  onVoted: () => void;
}) {
  const { auth } = useGlobal();
  const publicKey = (auth as { publicKey?: string } | null)?.publicKey || '';
  const [busy, setBusy] = useState<number | null>(null);
  // A vote counts once its block is in: until then, show it as sent.
  const [sent, setSent] = useState<number | null>(null);
  const options = poll?.options ?? embed.options;
  const chosen =
    sent ?? (publicKey && poll ? poll.votes[publicKey] : undefined);
  const canVote = Boolean(poll) && !actions.editing && Boolean(publicKey);
  const vote = async (index: number) => {
    if (busy !== null || index === chosen) return;
    setBusy(index);
    try {
      await voteOnPoll(embed.pollName, index);
      setSent(index);
      showSuccess('Vote sent. It counts once the next block is in.');
    } catch (error) {
      showFailure(error, "Couldn't send your vote. Try again.", 'Poll vote');
    } finally {
      setBusy(null);
      onVoted();
    }
  };
  const total = poll?.total ?? 0;
  const hidden = options.length - OPTIONS_SHOWN;
  return (
    <Box sx={{ display: 'grid', gap: 0.75 }}>
      {options.slice(0, OPTIONS_SHOWN).map((text, index) => {
        const count = poll ? (poll.counts[index] ?? 0) : null;
        return (
          <OptionRow
            key={`${index}:${text}`}
            text={text}
            count={count}
            share={count !== null && total > 0 ? count / total : 0}
            chosen={chosen === index}
            busy={busy === index}
            onVote={canVote ? () => void vote(index) : undefined}
          />
        );
      })}
      <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
        {[
          hidden > 0
            ? `${hidden} more ${hidden === 1 ? 'option' : 'options'}`
            : '',
          poll ? votesText(total) : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Typography>
    </Box>
  );
}

function PollCard({
  embed,
  tx,
  actions,
}: {
  embed: PollEmbed;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  const lookup = useChainLookup(embed.pollName, loadPoll, pollAgain);
  const poll = lookup.status === 'ready' ? lookup.value : null;
  const title =
    poll?.description || String(tx.description || '') || embed.pollName;
  const options = poll?.options ?? embed.options;
  return (
    <CardShell
      kind="poll"
      accent={theme.palette.primary.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={embed.vote === null ? 'Poll' : 'Poll vote'}
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Typography
          sx={{ fontSize: 16, fontWeight: 700, overflowWrap: 'anywhere' }}
        >
          {title}
        </Typography>
        {embed.vote === null ? (
          <Row label="By">
            <Person address={embed.actor} actions={actions} />
          </Row>
        ) : (
          <>
            <Row label="Voter">
              <Person address={embed.actor} actions={actions} />
            </Row>
            <Row label="Chose">
              <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>
                {options[embed.vote] ?? `Option ${embed.vote + 1}`}
              </Typography>
            </Row>
          </>
        )}
        {lookup.status === 'ready' && !poll ? (
          <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
            This poll isn&apos;t on your node yet.
          </Typography>
        ) : (
          <PollOptions
            embed={embed}
            poll={poll}
            actions={actions}
            onVoted={() => {
              void loadPoll(embed.pollName, { fresh: true }).finally(
                lookup.refresh
              );
            }}
          />
        )}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}

/** A poll's creation or a vote on it, with live results to vote on. */
export function PollChainCard({
  embed,
  tx,
  actions,
}: {
  embed: PollEmbed;
  tx: ChainTx;
  actions: CardActions;
}) {
  const app = parseRatingPoll(embed.pollName);
  return app ? (
    <RatingCard embed={embed} tx={tx} actions={actions} app={app} />
  ) : (
    <PollCard embed={embed} tx={tx} actions={actions} />
  );
}
