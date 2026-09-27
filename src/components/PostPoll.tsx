import { alpha, Box, CircularProgress, Typography, useTheme } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { usePollVotes } from '../hooks/usePollVotes';
import { publishedPollChoicesAtom } from '../state/global/polls';
import { pollChoiceMap, samePollChoices } from '../utils/pollChoice';
import { AnonPollVotes } from './AnonPollVotes';
import { PollVoters } from './PollVoters';
import { isAnonymousPoll, type PostPoll as PostPollData } from '../utils/polls';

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
        current.width === next.width && current.height === next.height ? current : next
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

export function PostPoll({
  postId,
  poll,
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
  const theme = useTheme();
  const anonymous = isAnonymousPoll(poll);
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
    groupId
  );
  const showResults = Boolean(myOptionId || (isAuthor && !isLoading) || total > 0);
  const publishChoices = useSetAtom(publishedPollChoicesAtom);
  useEffect(() => {
    if (!postId || anonymous) return;
    const next = pollChoiceMap(poll, votes);
    publishChoices((current) => {
      if (samePollChoices(current[postId], next)) return current;
      return { ...current, [postId]: next };
    });
  }, [anonymous, poll, postId, publishChoices, votes]);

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
        minWidth: 0,
        mt: 1.5,
        p: { xs: 1, sm: 1.25 },
        width: '100%',
      }}
    >
      {poll.options.map((option) => {
        const count = counts[option.id] || 0;
        const percent = total > 0 ? Math.round((count / total) * 100) : 0;
        const selected = myOptionId === option.id;
        const voters =
          votersByOption?.[option.id] ||
          votes.filter((vote) => vote.optionId === option.id);
        return (
          <Box
            key={option.id}
            sx={{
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
              animation: isLoading ? 'torqPollPulse 1.2s ease-in-out infinite' : undefined,
              transition: 'border-color 180ms ease, transform 180ms ease',
              zIndex: 1,
              '&:hover, &:focus-within': {
                borderColor: 'primary.main',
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
              disabled={isVoting}
              onClick={() => void vote(option.id)}
              type="button"
              sx={{
                bgcolor: 'transparent',
                border: 0,
                cursor: isVoting ? 'wait' : 'pointer',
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
                    ? alpha(theme.palette.primary.main, selected ? 0.46 : 0.32)
                    : 'transparent'
                }
              />
            )}
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                gap: 1,
                justifyContent: 'space-between',
                minHeight: 44,
                pointerEvents: 'none',
                px: { xs: 1.25, sm: 1.5 },
                py: 1,
                position: 'relative',
                zIndex: 1,
              }}
            >
              <Box sx={{ alignItems: 'flex-start', display: 'flex', gap: 0.75, minWidth: 0 }}>
                {selected && (
                  <CheckRoundedIcon
                    sx={{ color: 'primary.main', flexShrink: 0, fontSize: 18, mt: '2px' }}
                  />
                )}
                <Typography
                  sx={{
                    fontSize: 14,
                    fontWeight: selected ? 750 : 600,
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
        {isLoading ? (
          <>
            <CircularProgress size={14} thickness={5} />
            Loading votes…
            {total > 0 ? ` · ${total} so far` : ''}
          </>
        ) : (
          <>
            {anonymous ? 'Anonymous poll · ' : ''}
            {total === 0
              ? 'No votes yet'
              : `${total} ${total === 1 ? 'vote' : 'votes'}`}
            {myOptionId ? ' · Tap another choice to change your vote' : ''}
          </>
        )}
      </Typography>
    </Box>
  );
}
