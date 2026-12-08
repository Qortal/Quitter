import { type ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import type { DecisionInfo } from '../../utils/qmintership';

const YES = '#2E9E5B';
const NO = '#D2503F';

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/**
 * One bar: Yes in green from the left, No in red after it, and a tick where
 * the count passes when there is a bar to reach.
 */
function ScoreBar({
  yes,
  no,
  scale,
  mark,
  label,
}: {
  yes: number;
  no: number;
  scale: number;
  mark?: number;
  label: string;
}) {
  const theme = useTheme();
  const track = alpha(
    theme.palette.text.primary,
    theme.palette.mode === 'dark' ? 0.12 : 0.08
  );
  const width = (count: number) =>
    scale ? `${Math.min(100, (count / scale) * 100)}%` : '0%';
  return (
    <Box
      aria-label={label}
      role="img"
      sx={{
        bgcolor: track,
        borderRadius: 999,
        display: 'flex',
        height: 8,
        overflow: 'visible',
        position: 'relative',
      }}
    >
      <Box
        data-qmp-bar="yes"
        sx={{
          bgcolor: YES,
          borderRadius: no ? '999px 0 0 999px' : 999,
          height: '100%',
          transition: 'width 300ms ease',
          width: width(yes),
        }}
      />
      <Box
        data-qmp-bar="no"
        sx={{
          bgcolor: NO,
          borderRadius: yes ? '0 999px 999px 0' : 999,
          height: '100%',
          transition: 'width 300ms ease',
          width: width(no),
        }}
      />
      {mark && scale ? (
        <Box
          aria-hidden
          sx={{
            bgcolor: 'text.primary',
            borderRadius: 1,
            bottom: -3,
            left: `calc(${Math.min(100, (mark / scale) * 100)}% - 1px)`,
            opacity: 0.55,
            position: 'absolute',
            top: -3,
            width: 2,
          }}
        />
      ) : null}
    </Box>
  );
}

function Count({
  value,
  color,
  word,
}: {
  value: number;
  color: string;
  word: string;
}) {
  return (
    <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
      <Box component="span" sx={{ color, fontSize: 15, fontWeight: 800 }}>
        {value.toLocaleString()}
      </Box>{' '}
      {word}
    </Box>
  );
}

function ScoreRow({
  title,
  yes,
  no,
  yesWord,
  noWord,
  side,
  children,
}: {
  title: string;
  yes: number;
  no: number;
  yesWord: string;
  noWord: string;
  side?: string;
  children: ReactNode;
}) {
  return (
    <Box sx={{ mt: 1 }}>
      <Box
        sx={{
          alignItems: 'baseline',
          color: 'text.secondary',
          display: 'flex',
          flexWrap: 'wrap',
          fontSize: 12.5,
          gap: 1,
          mb: 0.5,
        }}
      >
        <Box
          component="span"
          sx={{
            color: 'text.primary',
            fontSize: 13,
            fontWeight: 700,
            mr: 'auto',
          }}
        >
          {title}
        </Box>
        <Count value={yes} color={YES} word={yesWord} />
        {noWord ? <Count value={no} color={NO} word={noWord} /> : null}
        {side ? (
          <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
            · {side}
          </Box>
        ) : null}
      </Box>
      {children}
    </Box>
  );
}

/** "Passed with 9 of 8", "Rejected", "Ran out of time with 3 of 8". */
function verdict(decision: DecisionInfo): string {
  const count = decision.approvers.length;
  switch (decision.status) {
    case 'approved':
      return `Passed with ${count} of ${decision.needed} approvals`;
    case 'rejected':
      return `Rejected by ${plural(decision.rejecters.length, 'Minter Admin', 'Minter Admins')}`;
    case 'expired':
      return `Ran out of time with ${count} of ${decision.needed} approvals`;
    default:
      return '';
  }
}

/**
 * The score of a nomination or a proposal: the Minter Admins' answers on
 * chain against the bar they must reach, and the community's advisory Yes
 * and No. "Score so far" while it is open, "Final score" once decided.
 */
export function Scores({
  decision,
  votes,
  final,
  note,
}: {
  /** The Minter Admins' side, when there is a transaction to answer. */
  decision: DecisionInfo | null;
  votes: { yes: number; no: number } | null;
  final: boolean;
  /** Said in place of the admins' score when there is none. */
  note?: string;
}) {
  const community = votes && votes.yes + votes.no ? votes : null;
  if (!decision && !community && !note) return null;
  const said = decision
    ? decision.approvers.length + decision.rejecters.length
    : 0;
  const total = community ? community.yes + community.no : 0;
  const share = community ? Math.round((community.yes / total) * 100) : 0;
  const ruling = final && decision ? verdict(decision) : '';
  return (
    <Box
      data-qmp-scores={final ? 'final' : 'open'}
      sx={{
        bgcolor: (theme) =>
          alpha(
            theme.palette.text.primary,
            theme.palette.mode === 'dark' ? 0.05 : 0.03
          ),
        border: 1,
        borderColor: 'divider',
        borderRadius: '12px',
        mt: 1.25,
        px: 1.5,
        py: 1.25,
      }}
    >
      <Box sx={{ alignItems: 'baseline', display: 'flex', gap: 1 }}>
        <Typography
          sx={{
            color: 'text.secondary',
            fontSize: 11.5,
            fontWeight: 750,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          {final ? 'Final score' : 'Score so far'}
        </Typography>
        {ruling ? (
          <Typography
            data-qmp-verdict={decision?.status}
            sx={{
              color:
                decision?.status === 'approved'
                  ? YES
                  : decision?.status === 'rejected'
                    ? NO
                    : 'text.secondary',
              fontSize: 12.5,
              fontWeight: 700,
              ml: 'auto',
              textAlign: 'right',
            }}
          >
            {ruling}
          </Typography>
        ) : null}
      </Box>
      {decision ? (
        <ScoreRow
          title="Minter Admins"
          yes={decision.approvers.length}
          no={decision.rejecters.length}
          yesWord="approved"
          noWord="rejected"
          side={`${decision.needed} needed`}
        >
          <ScoreBar
            yes={decision.approvers.length}
            no={decision.rejecters.length}
            scale={Math.max(decision.needed, said, 1)}
            mark={decision.needed}
            label={`${decision.approvers.length} of ${decision.needed} approvals, ${decision.rejecters.length} rejected`}
          />
        </ScoreRow>
      ) : note ? (
        <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.75 }}>
          {note}
        </Typography>
      ) : null}
      {community ? (
        <ScoreRow
          title="Community"
          yes={community.yes}
          no={community.no}
          yesWord="yes"
          noWord="no"
          side={`${share}% yes`}
        >
          <ScoreBar
            yes={community.yes}
            no={community.no}
            scale={total}
            label={`Community: ${community.yes} yes, ${community.no} no`}
          />
        </ScoreRow>
      ) : null}
    </Box>
  );
}

/** A Q-Mintership 3 poll's options, each with its share of the votes. */
export function PollScores({
  options,
  counts,
}: {
  options: string[];
  counts: number[];
}) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return null;
  const yesIndex = options.findIndex((option) => /^yes$/i.test(option));
  const noIndex = options.findIndex((option) => /^no$/i.test(option));
  const yesNo = yesIndex >= 0 && noIndex >= 0 && options.length === 2;
  return (
    <Box
      data-qmp-scores="poll"
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: '12px',
        mt: 1.25,
        px: 1.5,
        py: 1.25,
      }}
    >
      <Typography
        sx={{
          color: 'text.secondary',
          fontSize: 11.5,
          fontWeight: 750,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
        }}
      >
        Poll · {plural(total, 'vote', 'votes')}
      </Typography>
      {yesNo ? (
        <ScoreRow
          title="Board poll"
          yes={counts[yesIndex] ?? 0}
          no={counts[noIndex] ?? 0}
          yesWord="yes"
          noWord="no"
          side={`${Math.round(((counts[yesIndex] ?? 0) / total) * 100)}% yes`}
        >
          <ScoreBar
            yes={counts[yesIndex] ?? 0}
            no={counts[noIndex] ?? 0}
            scale={total}
            label={`Poll: ${counts[yesIndex] ?? 0} yes, ${counts[noIndex] ?? 0} no`}
          />
        </ScoreRow>
      ) : (
        options.map((option, index) => (
          <ScoreRow
            key={option}
            title={option}
            yes={counts[index] ?? 0}
            no={0}
            yesWord="votes"
            noWord=""
            side={`${Math.round(((counts[index] ?? 0) / total) * 100)}%`}
          >
            <ScoreBar
              yes={counts[index] ?? 0}
              no={0}
              scale={total}
              label={`${option}: ${counts[index] ?? 0}`}
            />
          </ScoreRow>
        ))
      )}
    </Box>
  );
}
