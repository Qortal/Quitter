import {
  alpha,
  Box,
  ButtonBase,
  CircularProgress,
  Typography,
  useTheme,
} from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import HowToVoteOutlinedIcon from '@mui/icons-material/HowToVoteOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { showError } from 'qapp-core';
import { useGroupOwnerName } from '../hooks/useGroupOwnerName';
import { usePollVoterChecks } from '../hooks/usePollVoterChecks';
import { usePollVotes } from '../hooks/usePollVotes';
import { publishedPollChoicesAtom } from '../state/global/polls';
import { pollChoiceMap, samePollChoices } from '../utils/pollChoice';
import { tallyPollVotes, type VoterAccount } from '../utils/pollEligibility';
import { AnonPollVotes } from './AnonPollVotes';
import { ImageViewer } from './ImageViewer';
import { PollVoters } from './PollVoters';
import { PollResultsSummary } from './PollResultsSummary';
import { PollGroupAvatar } from './PollVoterRulesFields';
import {
  isAnonymousPoll,
  labelPollOptions,
  pollChoiceTextBasis,
  pollEndsAt,
  pollHasImages,
  pollOptionImageUrl,
  pollTimeLeftLabel,
  pollVoterRules,
  pollVoterRulesSentence,
  pollWeighting,
  summarizePollResults,
  type PollOption,
  type PollVoterRules,
  type PostPoll as PostPollData,
} from '../utils/polls';
import { onMinuteTick } from '../utils/minuteTicker';
import { withQuietBoundary } from './RenderBoundary';

const WAVE_PERIOD = 32;

function pollFillPath(width: number, height: number) {
  const baseline = width - 4;
  const peak = width;
  const trough = width - 8;
  const periods = Math.ceil((height + WAVE_PERIOD) / WAVE_PERIOD) + 1;
  let path = `M0 0 H${baseline}`;
  for (let index = 0; index < periods; index += 1) {
    const y = index * WAVE_PERIOD;
    path += ` C ${peak} ${y + 8} ${peak} ${y + 8} ${baseline} ${y + 16}`;
    path += ` C ${trough} ${y + 24} ${trough} ${y + 24} ${baseline} ${y + 32}`;
  }
  path += ' H0 Z';
  return path;
}

function PollFill({
  optionId,
  percent,
  color,
}: {
  optionId: string;
  percent: number;
  color: string;
}) {
  const showWave = percent > 0 && percent < 100;
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ height: 0, width: 0 });

  useLayoutEffect(() => {
    const node = measureRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = { height: node.clientHeight, width: node.clientWidth };
      setSize((current) =>
        current.width === next.width && current.height === next.height
          ? current
          : next
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [percent]);

  const wavy = showWave && size.width >= 16 && size.height > 0;

  return (
    <Box
      sx={{
        borderRadius: 'inherit',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        position: 'absolute',
      }}
    >
      <Box
        ref={measureRef}
        data-testid={`poll-fill-${optionId}`}
        data-fill={percent > 0 ? 'color' : 'empty'}
        data-wave={showWave ? 'true' : 'false'}
        style={{ width: `${percent}%` }}
        sx={{
          bgcolor: wavy ? 'transparent' : color,
          height: '100%',
          left: 0,
          position: 'absolute',
          top: 0,
          transition: 'width 400ms ease',
        }}
      >
        {wavy ? (
          <Box
            component="svg"
            viewBox={`0 0 ${size.width} ${size.height}`}
            preserveAspectRatio="none"
            aria-hidden
            sx={{
              display: 'block',
              height: '100%',
              overflow: 'hidden',
              width: '100%',
            }}
          >
            <Box
              component="g"
              sx={{
                animation: 'torqPollWave 6s linear infinite',
                '@keyframes torqPollWave': {
                  from: { transform: 'translateY(0)' },
                  to: { transform: 'translateY(-32px)' },
                },
                '@media (prefers-reduced-motion: reduce)': {
                  animation: 'none',
                },
              }}
            >
              <path d={pollFillPath(size.width, size.height)} fill={color} />
            </Box>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}

/** setTimeout holds at most about 24.8 days. */
const MAX_TIMER_MS = 2_147_483_647;

/** The clock a poll shows its time left by: each minute, and at the close. */
function usePollClock(endsAt: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt == null) return;
    const left = endsAt - Date.now();
    setNow(Date.now());
    if (left <= 0) return;
    // One timer for every poll on screen, paused while Torq is hidden.
    const stopTicking = onMinuteTick(() => setNow(Date.now()));
    const close =
      left < MAX_TIMER_MS
        ? window.setTimeout(() => setNow(Date.now()), left + 50)
        : 0;
    return () => {
      stopTicking();
      window.clearTimeout(close);
    };
  }, [endsAt]);
  return now;
}

/** Columns for the picture choices on a wide screen; a phone fits two. */
function choiceColumns(count: number): number {
  return count === 3 || count >= 5 ? 3 : 2;
}

/**
 * Before the reader votes, a poll with pictures shows its choices as tiles
 * in a grid, all in view at once: tap the picture to look closer, tap the
 * button under it to vote.
 */
function ImageChoiceGrid({
  options,
  disabled,
  onVote,
  onOpenImage,
}: {
  options: PollOption[];
  disabled: boolean;
  onVote: (optionId: string) => void;
  onOpenImage: (optionId: string) => void;
}) {
  return (
    <Box
      role="radiogroup"
      aria-label="Poll options"
      data-testid="poll-image-choices"
      sx={{
        display: 'grid',
        gap: 1.25,
        gridTemplateColumns: `repeat(${choiceColumns(options.length)}, minmax(0, 1fr))`,
        minWidth: 0,
        '@media (max-width: 600px)': {
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        },
      }}
    >
      {options.map((option) => {
        const imageUrl = pollOptionImageUrl(option);
        return (
          <Box
            key={option.id}
            data-poll-card=""
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
              minWidth: 0,
            }}
          >
            {imageUrl ? (
              <ButtonBase
                aria-label={`View the picture for ${option.text}`}
                onClick={() => onOpenImage(option.id)}
                sx={{
                  aspectRatio: '1 / 1',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: '14px',
                  overflow: 'hidden',
                  width: '100%',
                  '@media (hover: hover)': {
                    '&:hover img': { transform: 'scale(1.03)' },
                  },
                }}
              >
                <Box
                  component="img"
                  src={imageUrl}
                  alt={option.text}
                  loading="lazy"
                  draggable={false}
                  sx={{
                    display: 'block',
                    height: '100%',
                    objectFit: 'cover',
                    transition: 'transform 240ms ease',
                    width: '100%',
                  }}
                />
              </ButtonBase>
            ) : (
              <Box
                aria-hidden
                sx={{
                  alignItems: 'center',
                  aspectRatio: '1 / 1',
                  bgcolor: 'action.hover',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: '14px',
                  color: 'text.disabled',
                  display: 'flex',
                  justifyContent: 'center',
                  width: '100%',
                }}
              >
                <ImageOutlinedIcon sx={{ fontSize: 36 }} />
              </Box>
            )}
            <ButtonBase
              role="radio"
              aria-checked={false}
              aria-label={`Vote for ${option.text}`}
              disabled={disabled}
              onClick={() => onVote(option.id)}
              sx={(theme) => ({
                border: `1px solid ${alpha(theme.palette.primary.main, 0.55)}`,
                borderRadius: '18px',
                color: 'primary.main',
                fontFamily: 'inherit',
                fontSize: 14,
                fontWeight: 700,
                lineHeight: 1.3,
                minHeight: 38,
                px: 1.5,
                py: 0.75,
                transition: 'background-color 160ms ease',
                width: '100%',
                '&:hover': {
                  backgroundColor: alpha(theme.palette.primary.main, 0.1),
                },
              })}
            >
              <Box
                component="span"
                sx={{
                  display: '-webkit-box',
                  overflow: 'hidden',
                  overflowWrap: 'anywhere',
                  textAlign: 'center',
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: 2,
                }}
              >
                {option.text}
              </Box>
            </ButtonBase>
          </Box>
        );
      })}
    </Box>
  );
}

/** Why the reader can't vote, such as "You can't vote: you're Level 1." */
function ineligibleReason(
  me: VoterAccount | undefined,
  rules: PollVoterRules,
  members: Set<string> | null
): string {
  const reasons: string[] = [];
  if (me && rules.minLevel && me.level < rules.minLevel) {
    reasons.push(`you're Level ${me.level}`);
  }
  if (me && rules.groupId && members && !members.has(me.address)) {
    const group = rules.groupName || `group #${rules.groupId}`;
    reasons.push(reasons.length ? `not in ${group}` : `you're not in ${group}`);
  }
  return reasons.length
    ? `You can't vote: ${reasons.join(' and ')}.`
    : "You can't vote in this poll.";
}

function VoterRulesNote({
  rules,
  note,
}: {
  rules: PollVoterRules;
  note: string;
}) {
  const ownerName = useGroupOwnerName(rules.groupId);
  return (
    <Box
      data-testid="poll-voter-rules"
      sx={{
        alignItems: 'center',
        display: 'flex',
        gap: 1,
        minWidth: 0,
        px: 0.5,
      }}
    >
      {rules.groupId ? (
        <PollGroupAvatar
          groupId={rules.groupId}
          groupName={rules.groupName || ''}
          ownerName={ownerName}
          size={24}
        />
      ) : (
        <HowToVoteOutlinedIcon
          sx={{ color: 'text.secondary', flexShrink: 0, fontSize: 20 }}
        />
      )}
      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{ fontSize: 13, fontWeight: 650, overflowWrap: 'anywhere' }}
        >
          {pollVoterRulesSentence(rules)}
        </Typography>
        {note ? (
          <Typography sx={{ color: 'text.secondary', fontSize: 12 }}>
            {note}
          </Typography>
        ) : null}
      </Box>
    </Box>
  );
}

function PostPollContent({
  postId,
  poll: publishedPoll,
  isAuthor = false,
  shouldFetch = true,
  groupId,
  onUserClick,
}: {
  postId: string;
  poll: PostPollData;
  isAuthor?: boolean;
  shouldFetch?: boolean;
  groupId?: number;
  onUserClick?: (userName: string) => void;
}) {
  // Photo-only choices read "Picture N" on their buttons and results.
  const poll = useMemo(() => labelPollOptions(publishedPoll), [publishedPoll]);
  const theme = useTheme();
  const anonymous = isAnonymousPoll(poll);
  const endsAt = pollEndsAt(poll);
  const now = usePollClock(endsAt);
  const closed = endsAt !== null && now >= endsAt;
  const imagePoll = pollHasImages(poll);
  const {
    counts,
    total,
    myOptionId,
    isLoading,
    isVoting,
    vote,
    votes = [],
    votersByOption,
  } = usePollVotes(
    postId,
    shouldFetch,
    anonymous ? poll.voteKey : undefined,
    groupId,
    endsAt
  );
  const rules = useMemo(() => pollVoterRules(poll), [poll]);
  const weighting = pollWeighting(poll);
  const voterNames = useMemo(
    () => votes.map((entry) => entry.userName),
    [votes]
  );
  const checks = usePollVoterChecks({
    rules,
    weighting,
    names: voterNames,
    shouldFetch,
  });
  // Rules and weighting count only the votes that qualify, each by its share.
  const tally = useMemo(
    () =>
      rules || weighting === 'minting'
        ? tallyPollVotes(votes, {
            rules,
            weighting,
            accounts: checks.accounts,
            members: checks.members,
          })
        : null,
    [checks.accounts, checks.members, rules, votes, weighting]
  );
  const countedVotes = tally ? tally.votes : votes;
  const voteCount = tally ? tally.votes.length : total;
  const shareOf = (optionId: string) =>
    (tally ? tally.shares[optionId] : counts[optionId]) || 0;
  const totalShare = tally ? tally.totalShare : total;
  const checkingVoters = Boolean(tally && tally.pending > 0);
  const cannotVote = checks.myCheck === 'ineligible';
  const checkingMe = checks.myCheck === 'checking';
  const rulesNote = cannotVote
    ? ineligibleReason(checks.me, rules!, checks.members)
    : '';
  const castVote = (optionId: string) => {
    if (cannotVote) {
      showError(rulesNote);
      return;
    }
    if (checkingMe) return;
    void vote(optionId);
  };
  // Picture choices stay large until the reader votes, as on X.
  const showResults = imagePoll
    ? Boolean(myOptionId || closed || cannotVote || (isAuthor && !isLoading))
    : Boolean(
        myOptionId ||
          (isAuthor && !isLoading) ||
          voteCount > 0 ||
          closed ||
          cannotVote
      );
  const topShare = Math.max(0, ...poll.options.map((o) => shareOf(o.id)));
  const isWinner = (optionId: string) =>
    closed && topShare > 0 && shareOf(optionId) === topShare;
  const countOf = (optionId: string) =>
    (tally ? tally.counts[optionId] : counts[optionId]) || 0;
  const votersFor = (optionId: string) =>
    tally
      ? tally.votersByOption[optionId] || []
      : votersByOption?.[optionId] ||
        votes.filter((entry) => entry.optionId === optionId);
  // Once a timed poll has ended, it leads with who won: on the post, and
  // wherever it is reposted or quoted.
  const showSummary =
    closed && endsAt !== null && !isLoading && !checkingVoters;
  const summary = showSummary
    ? summarizePollResults(poll.options, {
        shareOf,
        countOf,
        totalShare,
        voteCount,
      })
    : null;
  const pictures = useMemo(
    () =>
      poll.options
        .map((option) => ({ id: option.id, url: pollOptionImageUrl(option) }))
        .filter((picture) => picture.url),
    [poll.options]
  );
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const openPicture = (optionId: string) => {
    const index = pictures.findIndex((picture) => picture.id === optionId);
    if (index >= 0) setViewerIndex(index);
  };
  const publishChoices = useSetAtom(publishedPollChoicesAtom);
  useEffect(() => {
    if (!postId || anonymous) return;
    const next = pollChoiceMap(poll, countedVotes);
    publishChoices((current) => {
      if (samePollChoices(current[postId], next)) return current;
      return { ...current, [postId]: next };
    });
  }, [anonymous, countedVotes, poll, postId, publishChoices]);

  return (
    <Box
      aria-busy={isLoading}
      data-testid="post-poll"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '16px',
        display: 'grid',
        gap: 1,
        // Choice rows lift on hover; keep that from reaching past the poll.
        isolation: 'isolate',
        minWidth: 0,
        mt: 1.5,
        p: { xs: 1, sm: 1.25 },
        width: '100%',
      }}
    >
      {showSummary ? (
        <PollResultsSummary
          summary={summary}
          endsAt={endsAt}
          anonymous={anonymous}
          byMinterWeight={weighting === 'minting'}
          excluded={tally?.excluded ?? 0}
          winnerVoters={
            summary
              ? summary.winners.flatMap((option) => votersFor(option.id))
              : []
          }
          onUserClick={onUserClick}
        />
      ) : null}
      {rules ? <VoterRulesNote rules={rules} note={rulesNote} /> : null}
      {imagePoll && !showResults ? (
        <ImageChoiceGrid
          options={poll.options}
          disabled={isVoting || closed || checkingMe}
          onVote={castVote}
          onOpenImage={openPicture}
        />
      ) : null}
      {(imagePoll && !showResults ? [] : poll.options).map((option) => {
        const count = countOf(option.id);
        const percent =
          totalShare > 0
            ? Math.round((shareOf(option.id) / totalShare) * 100)
            : 0;
        // A reader outside the rules has no counted vote to mark.
        const selected = !cannotVote && myOptionId === option.id;
        const winner = isWinner(option.id);
        const thumbnail = imagePoll ? pollOptionImageUrl(option) : '';
        const voters = votersFor(option.id);
        const row = (
          <Box
            key={option.id}
            sx={{
              flex: thumbnail ? 1 : undefined,
              minWidth: 0,
              bgcolor: 'transparent',
              border: '1px solid',
              borderColor: selected ? 'primary.main' : 'divider',
              borderRadius: '12px',
              overflow: 'visible',
              position: 'relative',
              '@keyframes torqPollPulse': {
                '0%, 100%': { opacity: 1 },
                '50%': { opacity: 0.58 },
              },
              animation: isLoading
                ? 'torqPollPulse 1.2s ease-in-out infinite'
                : undefined,
              transition: 'border-color 180ms ease, transform 180ms ease',
              zIndex: 1,
              '&:hover, &:focus-within': {
                borderColor:
                  closed || cannotVote
                    ? selected
                      ? 'primary.main'
                      : 'divider'
                    : 'primary.main',
                transform: showResults ? 'none' : 'translateY(-1px)',
                zIndex: 5,
              },
            }}
          >
            <Box
              aria-label={
                showResults
                  ? `${option.text}, ${percent} percent`
                  : `Vote for ${option.text}`
              }
              component="button"
              disabled={isVoting || closed || checkingMe}
              onClick={() => castVote(option.id)}
              type="button"
              sx={{
                bgcolor: 'transparent',
                border: 0,
                cursor:
                  closed || cannotVote
                    ? 'default'
                    : isVoting || checkingMe
                      ? 'wait'
                      : 'pointer',
                inset: 0,
                p: 0,
                position: 'absolute',
                zIndex: 0,
              }}
            />
            {showResults && (
              <PollFill
                optionId={option.id}
                percent={percent}
                color={
                  percent > 0
                    ? alpha(
                        theme.palette.primary.main,
                        selected || winner ? 0.46 : closed ? 0.2 : 0.32
                      )
                    : 'transparent'
                }
              />
            )}
            <Box
              sx={{
                alignItems: 'center',
                columnGap: 1,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                minHeight: 44,
                pointerEvents: 'none',
                px: { xs: 1.25, sm: 1.5 },
                py: 1,
                position: 'relative',
                rowGap: 0.75,
                zIndex: 1,
              }}
            >
              <Box
                data-testid={`poll-choice-${option.id}`}
                style={{
                  flexBasis: showResults
                    ? pollChoiceTextBasis(option.text, selected)
                    : '100%',
                }}
                sx={{
                  alignItems: 'flex-start',
                  display: 'flex',
                  flexGrow: 1,
                  flexShrink: 1,
                  // The basis counts in letters of this size.
                  fontSize: 14,
                  gap: 0.75,
                  minWidth: 0,
                }}
              >
                {selected && (
                  <CheckRoundedIcon
                    sx={{
                      color: 'primary.main',
                      flexShrink: 0,
                      fontSize: 18,
                      mt: '2px',
                    }}
                  />
                )}
                <Typography
                  sx={{
                    fontSize: 14,
                    fontWeight: selected || winner ? 750 : 600,
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                  }}
                >
                  {option.text}
                </Typography>
              </Box>
              {showResults && (
                <Box
                  sx={{
                    alignItems: 'center',
                    display: 'flex',
                    flexShrink: 0,
                    gap: 0.75,
                    ml: 'auto',
                  }}
                >
                  <Box sx={{ pointerEvents: 'auto' }}>
                    {anonymous ? (
                      <AnonPollVotes count={count} optionText={option.text} />
                    ) : (
                      <PollVoters
                        optionText={option.text}
                        percent={percent}
                        voters={voters}
                        onUserClick={onUserClick}
                      />
                    )}
                  </Box>
                  {anonymous ? (
                    <Typography
                      sx={{
                        color: percent > 0 ? 'primary.main' : 'text.secondary',
                        flexShrink: 0,
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      {percent}%
                    </Typography>
                  ) : null}
                </Box>
              )}
            </Box>
          </Box>
        );
        if (!thumbnail) return row;
        return (
          <Box
            key={option.id}
            sx={{ alignItems: 'stretch', display: 'flex', gap: 1, minWidth: 0 }}
          >
            <ButtonBase
              aria-label={`View the picture for ${option.text}`}
              onClick={() => openPicture(option.id)}
              sx={{
                alignSelf: 'center',
                border: '1px solid',
                borderColor: selected || winner ? 'primary.main' : 'divider',
                borderRadius: '12px',
                flexShrink: 0,
                height: 48,
                overflow: 'hidden',
                width: 48,
              }}
            >
              <Box
                component="img"
                src={thumbnail}
                alt=""
                loading="lazy"
                sx={{ height: '100%', objectFit: 'cover', width: '100%' }}
              />
            </ButtonBase>
            {row}
          </Box>
        );
      })}
      <Typography
        sx={{
          alignItems: 'center',
          color: isLoading ? 'text.primary' : 'text.secondary',
          display: 'flex',
          fontSize: 13,
          fontWeight: isLoading ? 700 : 400,
          gap: 0.75,
          lineHeight: 1.4,
          px: 0.5,
        }}
      >
        {isLoading || checkingVoters ? (
          <>
            <CircularProgress size={14} thickness={5} />
            {isLoading ? 'Loading votes…' : 'Checking voters…'}
            {voteCount > 0 ? ` · ${voteCount} so far` : ''}
          </>
        ) : (
          <>
            {anonymous ? 'Anonymous poll · ' : ''}
            {voteCount === 0
              ? 'No votes yet'
              : `${voteCount} ${voteCount === 1 ? 'vote' : 'votes'}`}
            {weighting === 'minting' ? ' · By minter weight' : ''}
            {tally && tally.excluded > 0
              ? ` · ${tally.excluded} not counted`
              : ''}
            {endsAt !== null ? ` · ${pollTimeLeftLabel(endsAt, now)}` : ''}
            {myOptionId && !closed && !cannotVote
              ? ' · Tap another choice to change your vote'
              : ''}
          </>
        )}
      </Typography>
      {pictures.length > 0 ? (
        <ImageViewer
          open={viewerIndex !== null}
          images={pictures.map((picture) => picture.url)}
          index={viewerIndex ?? 0}
          onClose={() => setViewerIndex(null)}
          onIndexChange={setViewerIndex}
        />
      ) : null}
    </Box>
  );
}

// One that breaks hides itself, not the post around it.
export const PostPoll = withQuietBoundary(PostPollContent, 'PostPoll');
