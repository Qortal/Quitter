import { alpha, Box, Typography, useTheme } from '@mui/material';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import HowToVoteOutlinedIcon from '@mui/icons-material/HowToVoteOutlined';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import type { PollVote } from '../hooks/usePollVotes';
import {
  pollEndedLabel,
  pollOptionImageUrl,
  type PollResultsSummary as Summary,
} from '../utils/polls';

const GOLD = '#F5B301';
const MAX_FACES = 5;

function plural(count: number, one: string, many = `${one}s`) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** "a, b and 3 others" for who chose the winner. */
function chosenBy(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  const others = names.length - 2;
  return `${names[0]}, ${names[1]} and ${plural(others, 'other')}`;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Box
      sx={(theme) => ({
        bgcolor: alpha(theme.palette.background.paper, 0.6),
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '12px',
        minWidth: 0,
        px: 1.25,
        py: 0.875,
      })}
    >
      <Typography
        noWrap
        sx={{ fontSize: 17, fontWeight: 800, lineHeight: 1.2 }}
      >
        {value}
      </Typography>
      <Typography
        noWrap
        sx={{ color: 'text.secondary', fontSize: 11.5, fontWeight: 600 }}
      >
        {label}
      </Typography>
    </Box>
  );
}

/**
 * The outcome of a closed poll, at the top of it when the poll is reposted
 * or quoted: who won, by how much, and how many took part.
 */
export function PollResultsSummary({
  summary,
  endsAt,
  anonymous,
  byMinterWeight,
  excluded,
  winnerVoters,
  onUserClick,
}: {
  summary: Summary | null;
  endsAt: number;
  anonymous: boolean;
  byMinterWeight: boolean;
  excluded: number;
  winnerVoters: PollVote[];
  onUserClick?: (userName: string) => void;
}) {
  const theme = useTheme();
  const ended = pollEndedLabel(endsAt);

  if (!summary) {
    return (
      <Box
        data-testid="poll-results-summary"
        data-outcome="no-votes"
        sx={{
          alignItems: 'center',
          bgcolor: 'action.hover',
          borderRadius: '14px',
          display: 'flex',
          gap: 1.25,
          px: 1.5,
          py: 1.25,
        }}
      >
        <HowToVoteOutlinedIcon sx={{ color: 'text.secondary' }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 14, fontWeight: 750 }}>
            Poll closed with no votes
          </Typography>
          <Typography sx={{ color: 'text.secondary', fontSize: 12 }}>
            {ended}
          </Typography>
        </Box>
      </Box>
    );
  }

  const tie = summary.winners.length > 1;
  const winner = summary.winners[0];
  const picture = tie ? '' : pollOptionImageUrl(winner);
  const faces = anonymous ? [] : winnerVoters.slice(0, MAX_FACES);
  const voterNames = anonymous ? [] : winnerVoters.map((v) => v.userName);
  const headline = tie
    ? summary.winners.map((option) => option.text).join(' · ')
    : winner.text;
  const votesLine = byMinterWeight
    ? 'by minter weight'
    : `${summary.winnerVotes.toLocaleString()} of ${plural(summary.voteCount, 'vote')}`;
  const detail = tie
    ? `${plural(summary.winners.length, 'choice')} tied · ${byMinterWeight ? 'by minter weight' : `${plural(summary.winnerVotes, 'vote')} each`}`
    : summary.runnerUp
      ? `${votesLine} · “${summary.runnerUp.option.text}” next at ${summary.runnerUp.percent}%`
      : `${votesLine} · the only choice picked`;

  return (
    <Box
      data-testid="poll-results-summary"
      data-outcome={tie ? 'tie' : 'winner'}
      sx={{
        background: `linear-gradient(135deg, ${alpha(GOLD, theme.palette.mode === 'dark' ? 0.16 : 0.14)} 0%, ${alpha(theme.palette.primary.main, 0.08)} 100%)`,
        border: '1px solid',
        borderColor: alpha(GOLD, 0.38),
        borderRadius: '14px',
        display: 'grid',
        gap: 1.25,
        minWidth: 0,
        overflow: 'hidden',
        p: { xs: 1.25, sm: 1.5 },
        position: 'relative',
      }}
    >
      <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
        <Box
          aria-hidden
          sx={{
            alignItems: 'center',
            bgcolor: alpha(GOLD, 0.2),
            borderRadius: '50%',
            color: GOLD,
            display: 'flex',
            flexShrink: 0,
            height: 28,
            justifyContent: 'center',
            width: 28,
          }}
        >
          <EmojiEventsRoundedIcon sx={{ fontSize: 17 }} />
        </Box>
        <Typography
          sx={{
            fontSize: 11.5,
            fontWeight: 800,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          {tie ? "It's a tie" : 'Winner'}
        </Typography>
        <Typography sx={{ color: 'text.secondary', fontSize: 12, ml: 'auto' }}>
          {ended}
        </Typography>
      </Box>

      <Box
        sx={{ alignItems: 'center', display: 'flex', gap: 1.25, minWidth: 0 }}
      >
        {picture ? (
          <Box
            component="img"
            src={picture}
            alt=""
            loading="lazy"
            sx={{
              border: `2px solid ${GOLD}`,
              borderRadius: '12px',
              flexShrink: 0,
              height: 56,
              objectFit: 'cover',
              width: 56,
            }}
          />
        ) : null}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            data-testid="poll-results-winner"
            sx={{
              fontSize: { xs: 18, sm: 20 },
              fontWeight: 850,
              lineHeight: 1.2,
              overflowWrap: 'anywhere',
            }}
          >
            {headline}
          </Typography>
          <Typography
            sx={{ color: 'text.secondary', fontSize: 12.5, mt: 0.25 }}
          >
            {detail}
          </Typography>
        </Box>
        <Typography
          aria-hidden
          sx={{
            color: theme.palette.mode === 'dark' ? GOLD : '#B57F00',
            flexShrink: 0,
            fontSize: { xs: 28, sm: 32 },
            fontVariantNumeric: 'tabular-nums',
            fontWeight: 900,
            lineHeight: 1,
          }}
        >
          {summary.winnerPercent}%
        </Typography>
      </Box>

      <Box
        aria-hidden
        sx={{
          bgcolor: alpha(theme.palette.text.primary, 0.08),
          borderRadius: 99,
          height: 6,
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            background: `linear-gradient(90deg, ${GOLD}, ${theme.palette.primary.main})`,
            borderRadius: 99,
            height: '100%',
            width: `${summary.winnerPercent}%`,
          }}
        />
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 0.75,
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        }}
      >
        <Stat
          value={summary.voteCount.toLocaleString()}
          label={summary.voteCount === 1 ? 'vote cast' : 'votes cast'}
        />
        <Stat
          value={tie ? `${summary.winners.length}-way` : `+${summary.lead}`}
          label={tie ? 'tie' : 'point lead'}
        />
        <Stat value={String(summary.choices)} label="choices" />
      </Box>

      {faces.length > 0 ? (
        <Box
          sx={{ alignItems: 'center', display: 'flex', gap: 1, minWidth: 0 }}
        >
          <Box sx={{ display: 'flex', flexShrink: 0, pl: '6px' }}>
            {faces.map((vote) => (
              <QortalAvatar
                key={vote.userName}
                name={vote.userName}
                alt={`${vote.userName} avatar`}
                revRing={false}
                onClick={(event) => {
                  event.stopPropagation();
                  onUserClick?.(vote.userName);
                }}
                sx={{
                  border: '2px solid',
                  borderColor: 'background.paper',
                  cursor: onUserClick ? 'pointer' : 'default',
                  fontSize: 11,
                  height: 26,
                  ml: '-6px',
                  width: 26,
                }}
              >
                {vote.userName[0]?.toUpperCase()}
              </QortalAvatar>
            ))}
          </Box>
          <Typography
            noWrap
            sx={{ color: 'text.secondary', fontSize: 12.5, minWidth: 0 }}
          >
            {tie ? 'Voters include ' : 'Chosen by '}
            {voterNames.length <= 2 ? (
              voterNames.map((name, index) => (
                <span key={name}>
                  {index > 0 ? ' and ' : ''}
                  <b>
                    <QortalDisplayName name={name} />
                  </b>
                </span>
              ))
            ) : (
              <b>{chosenBy(voterNames)}</b>
            )}
          </Typography>
        </Box>
      ) : null}

      {excluded > 0 || byMinterWeight ? (
        <Typography sx={{ color: 'text.secondary', fontSize: 11.5 }}>
          {[
            byMinterWeight ? 'Shares by blocks minted' : '',
            excluded > 0
              ? `${plural(excluded, 'vote')} outside the voter rules not counted`
              : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
      ) : null}
    </Box>
  );
}
