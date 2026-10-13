import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { IconButton, Tooltip } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import { HOVER_MEDIA } from '../../styles/pressable';
import { SUPER_GOLD, superGoldText } from './superLikeStyle';

const LEAVE_MS = 200;

const Button = styled(IconButton)(({ theme }) => ({
  position: 'relative',
  padding: theme.spacing(1),
  borderRadius: '50%',
  color: superGoldText(theme),
  transition: 'background-color 0.2s ease, transform 0.2s ease',
  '@keyframes torqSuperLikeButtonIn': {
    '0%': { opacity: 0, transform: 'scale(0.3) rotate(-35deg)' },
    '60%': { opacity: 1, transform: 'scale(1.18) rotate(8deg)' },
    '100%': { opacity: 1, transform: 'scale(1) rotate(0deg)' },
  },
  '@keyframes torqSuperLikeButtonOut': {
    from: { opacity: 1, transform: 'scale(1)' },
    to: { opacity: 0, transform: 'scale(0.4)' },
  },
  '@keyframes torqSuperLikeSpark': {
    '0%': { opacity: 0, transform: 'translate(0, 0) scale(0.4)' },
    '30%': { opacity: 1 },
    '100%': {
      opacity: 0,
      transform: 'translate(var(--spark-x), var(--spark-y)) scale(1)',
    },
  },
  '&[data-entering]': {
    animation: 'torqSuperLikeButtonIn 420ms cubic-bezier(0.2, 0.85, 0.2, 1)',
  },
  '&[data-leaving]': {
    animation: `torqSuperLikeButtonOut ${LEAVE_MS}ms ease forwards`,
    pointerEvents: 'none',
  },
  '& .spark': {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 4,
    height: 4,
    margin: -2,
    borderRadius: '50%',
    backgroundColor: SUPER_GOLD,
    opacity: 0,
    pointerEvents: 'none',
    animation: 'torqSuperLikeSpark 560ms ease-out 80ms',
  },
  '&[data-active] svg': {
    filter: `drop-shadow(0 0 4px ${alpha(SUPER_GOLD, 0.65)})`,
  },
  [HOVER_MEDIA]: {
    '&:hover': {
      backgroundColor: alpha(
        SUPER_GOLD,
        theme.palette.mode === 'dark' ? 0.16 : 0.14
      ),
      transform: 'scale(1.1)',
    },
  },
  '@media (pointer: coarse)': {
    minWidth: 44,
    minHeight: 44,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-entering], &[data-leaving], & .spark': { animation: 'none' },
  },
}));

const SPARKS = [
  { x: '-13px', y: '-11px' },
  { x: '14px', y: '-9px' },
  { x: '0px', y: '-16px' },
  { x: '-10px', y: '10px' },
  { x: '12px', y: '11px' },
];

/**
 * The SuperLike button beside the like count. It springs in once the post is
 * liked, and stays (filled) once you have SuperLiked it.
 */
export function SuperLikeButton({
  shown,
  active,
  onClick,
}: {
  shown: boolean;
  /** You have SuperLiked this post. */
  active: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const [present, setPresent] = useState(shown);
  const [leaving, setLeaving] = useState(false);
  // Only a button that appears while you watch springs in.
  const [entering, setEntering] = useState(false);
  const wasShown = useRef(shown);

  useEffect(() => {
    if (wasShown.current === shown) return;
    wasShown.current = shown;
    if (shown) {
      setPresent(true);
      setLeaving(false);
      setEntering(true);
      const timer = window.setTimeout(() => setEntering(false), 700);
      return () => window.clearTimeout(timer);
    }
    setLeaving(true);
    const timer = window.setTimeout(() => {
      setPresent(false);
      setLeaving(false);
    }, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);

  if (!present) return null;

  const label = active ? 'SuperLike again' : 'SuperLike';
  return (
    <Tooltip
      title={active ? 'SuperLike again' : 'Send a SuperLike'}
      enterDelay={400}
      disableTouchListener
      disableInteractive
    >
      <Button
        size="small"
        aria-label={label}
        data-testid="superlike-button"
        data-active={active ? '' : undefined}
        data-entering={entering ? '' : undefined}
        data-leaving={leaving ? '' : undefined}
        onClick={(event) => {
          event.stopPropagation();
          onClick(event);
        }}
      >
        {active ? (
          <AutoAwesomeRoundedIcon sx={{ fontSize: 19 }} />
        ) : (
          <AutoAwesomeOutlinedIcon sx={{ fontSize: 19 }} />
        )}
        {entering
          ? SPARKS.map((spark, index) => (
              <span
                key={index}
                className="spark"
                aria-hidden
                style={
                  {
                    '--spark-x': spark.x,
                    '--spark-y': spark.y,
                  } as CSSProperties
                }
              />
            ))
          : null}
      </Button>
    </Tooltip>
  );
}
