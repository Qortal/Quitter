import {
  alpha,
  Box,
  ButtonBase,
  CircularProgress,
  IconButton,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { usePollVotes } from '../hooks/usePollVotes';
import { publishedPollChoicesAtom } from '../state/global/polls';
import { pollChoiceMap, samePollChoices } from '../utils/pollChoice';
import { AnonPollVotes } from './AnonPollVotes';
import { ImageViewer } from './ImageViewer';
import { PollVoters } from './PollVoters';
import {
  isAnonymousPoll,
  pollEndsAt,
  pollHasImages,
  pollOptionImageUrl,
  pollTimeLeftLabel,
  type PollOption,
  type PostPoll as PostPollData,
} from '../utils/polls';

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
    const tick = window.setInterval(() => setNow(Date.now()), 60_000);
    const close =
      left < MAX_TIMER_MS
        ? window.setTimeout(() => setNow(Date.now()), left + 50)
        : 0;
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(close);
    };
  }, [endsAt]);
  return now;
}

const CARD_GAP = 10;

/**
 * Before the reader votes, a poll with pictures shows its choices as big
 * tiles in a row they can swipe: tap the picture to look closer, tap the
 * button under it to vote.
 */
function ImageChoiceCarousel({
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
  const trackRef = useRef<HTMLDivElement>(null);
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [edges, setEdges] = useState({ start: true, end: true });

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const measure = () => {
      const start = track.scrollLeft <= 4;
      const end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
      setEdges((current) =>
        current.start === start && current.end === end
          ? current
          : { start, end }
      );
    };
    measure();
    track.addEventListener('scroll', measure, { passive: true });
    if (typeof ResizeObserver === 'undefined') {
      return () => track.removeEventListener('scroll', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => {
      track.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [options.length]);

  const page = (direction: 1 | -1) => {
    const track = trackRef.current;
    const card = track?.querySelector<HTMLElement>('[data-poll-card]');
    if (!track || !card) return;
    track.scrollBy({
      left: direction * (card.offsetWidth + CARD_GAP),
      behavior: 'smooth',
    });
  };

  const arrow = (direction: 1 | -1) => (
    <IconButton
      aria-label={direction === 1 ? 'Next choices' : 'Previous choices'}
      onClick={() => page(direction)}
      size="small"
      sx={(theme) => ({
        [direction === 1 ? 'right' : 'left']: 6,
        backgroundColor: alpha(theme.palette.background.paper, 0.92),
        border: `1px solid ${theme.palette.divider}`,
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
        position: 'absolute',
        top: 'calc(var(--poll-card) / 2)',
        transform: 'translateY(-50%)',
        zIndex: 2,
        '&:hover': { backgroundColor: theme.palette.background.paper },
      })}
    >
      {direction === 1 ? (
        <ChevronRightRoundedIcon />
      ) : (
        <ChevronLeftRoundedIcon />
      )}
    </IconButton>
  );

  return (
    <Box
      sx={{
        position: 'relative',
        minWidth: 0,
        '--poll-card': '200px',
        '@media (max-width: 1000px)': { '--poll-card': 'min(58vw, 210px)' },
      }}
    >
      <Box
        ref={trackRef}
        role="radiogroup"
        aria-label="Poll options"
        data-testid="poll-image-choices"
        sx={{
          display: 'flex',
          gap: `${CARD_GAP}px`,
          overflowX: 'auto',
          overscrollBehaviorX: 'contain',
          scrollSnapType: 'x mandatory',
          scrollbarWidth: 'none',
          pb: 0.25,
          '&::-webkit-scrollbar': { display: 'none' },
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
                flex: '0 0 auto',
                flexDirection: 'column',
                gap: 1,
                scrollSnapAlign: 'start',
                width: 'var(--poll-card)',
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
      {finePointer && !edges.start ? arrow(-1) : null}
      {finePointer && !edges.end ? arrow(1) : null}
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
  // Picture choices stay large until the reader votes, as on X.
  const showResults = imagePoll
    ? Boolean(myOptionId || closed || (isAuthor && !isLoading))
    : Boolean(myOptionId || (isAuthor && !isLoading) || total > 0 || closed);
  const topCount = Math.max(0, ...poll.options.map((o) => counts[o.id] || 0));
  const isWinner = (optionId: string) =>
    closed && topCount > 0 && (counts[optionId] || 0) === topCount;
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
        // Choice rows lift on hover; keep that from reaching past the poll.
        isolation: 'isolate',
        minWidth: 0,
        mt: 1.5,
        p: { xs: 1, sm: 1.25 },
        width: '100%',
      }}
    >
      {imagePoll && !showResults ? (
        <ImageChoiceCarousel
          options={poll.options}
          disabled={isVoting || closed}
          onVote={(optionId) => void vote(optionId)}
          onOpenImage={openPicture}
        />
      ) : null}
      {(imagePoll && !showResults ? [] : poll.options).map((option) => {
        const count = counts[option.id] || 0;
        const percent = total > 0 ? Math.round((count / total) * 100) : 0;
        const selected = myOptionId === option.id;
        const winner = isWinner(option.id);
        const thumbnail = imagePoll ? pollOptionImageUrl(option) : '';
        const voters =
          votersByOption?.[option.id] ||
          votes.filter((vote) => vote.optionId === option.id);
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
                borderColor: closed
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
              disabled={isVoting || closed}
              onClick={() => void vote(option.id)}
              type="button"
              sx={{
                bgcolor: 'transparent',
                border: 0,
                cursor: closed ? 'default' : isVoting ? 'wait' : 'pointer',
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
              <Box
                sx={{
                  alignItems: 'flex-start',
                  display: 'flex',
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
            {endsAt !== null ? ` · ${pollTimeLeftLabel(endsAt, now)}` : ''}
            {myOptionId && !closed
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
