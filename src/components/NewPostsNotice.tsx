import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, ButtonBase, Typography, Avatar } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import { REV_EASE_IN, playMotion } from '../utils/revMotion';

const Notice = styled(ButtonBase)({
  marginLeft: 'auto',
  flexShrink: 0,
  borderRadius: 999,
  overflow: 'hidden',
  '@media (max-width: 1000px)': {
    display: 'none',
  },
});

const FullChip = styled(Box)(({ theme }) => ({
  padding: '6px 12px',
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.75),
  borderRadius: 999,
  background: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  boxShadow: `0 2px 8px ${theme.palette.primary.main}66`,
}));

// The enter and exit use `translate`, so they add to the `transform` that
// follows the header.
const slideIn = keyframes({
  from: { opacity: 0, translate: '0 -14px' },
  to: { opacity: 1, translate: '0 0' },
});

const SLIDE_OUT: Keyframe[] = [
  { opacity: 1, translate: '0 0' },
  { opacity: 0, translate: '0 -14px' },
];

const FloatingNotice = styled(ButtonBase)(({ theme }) => ({
  display: 'none',
  position: 'fixed',
  top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
  left: '50%',
  // Below the side panel and its backdrop (1200).
  zIndex: 1100,
  // 12px under the home header while it shows: 70px tall, 56px on a phone
  // or 74px with Revs, plus a 1px border.
  transform: 'translate(-50%, 71px)',
  // The header's own motion, so the two move as one.
  transition: 'transform 260ms cubic-bezier(0.2, 0.9, 0.25, 1)',
  animation: `${slideIn} 280ms cubic-bezier(0.2, 0.8, 0.2, 1)`,
  [theme.breakpoints.down('sm')]: {
    transform: 'translate(-50%, 57px)',
    '&[data-revs]': { transform: 'translate(-50%, 75px)' },
  },
  '&[data-header-hidden]': {
    transform: 'translate(-50%, 0)',
    transition: 'transform 200ms cubic-bezier(0.4, 0, 1, 1)',
  },
  '&[data-leaving]': { pointerEvents: 'none' },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    '&, &[data-header-hidden]': { transition: 'none' },
  },
  alignItems: 'center',
  gap: 8,
  height: 40,
  padding: '0 14px 0 10px',
  borderRadius: 999,
  background: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  boxShadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
  fontSize: 15,
  fontWeight: 800,
  letterSpacing: '-0.01em',
  lineHeight: 1,
  whiteSpace: 'nowrap',
  '@media (max-width: 1000px)': {
    display: 'inline-flex',
  },
}));

const AvatarGroup = styled(Box)({
  display: 'flex',
  alignItems: 'center',
});

const StyledAvatar = styled(Avatar)(({ theme }) => ({
  width: 26,
  height: 26,
  border: `2px solid ${theme.palette.primary.contrastText}`,
  marginLeft: -8,
  fontSize: 11,
  fontWeight: 700,
  '&:first-of-type': {
    marginLeft: 0,
  },
}));

function faceNames(names: string[]): string[] {
  return [...new Set(names.filter(Boolean))].slice(0, 3);
}

function Faces({ names }: { names: string[] }) {
  const faces = faceNames(names);
  if (!faces.length) return null;
  return (
    <AvatarGroup>
      {faces.map((user, index) => (
        <StyledAvatar
          key={user}
          src={`/arbitrary/THUMBNAIL/${encodeURIComponent(user)}/qortal_avatar?apiVersion=2`}
          alt={user}
          sx={{ zIndex: faces.length - index }}
        >
          {user.charAt(0).toUpperCase()}
        </StyledAvatar>
      ))}
    </AvatarGroup>
  );
}

type PillPhase = 'shown' | 'leaving' | 'gone';

export function NewPostsNotice({
  names,
  onClick,
  active = true,
  headerHidden = false,
  revs = false,
}: {
  /** Who posted. Empty once the posts are seen, which sends the pill away. */
  names: string[];
  onClick: () => void;
  /** False while another page covers the feed. The pill waits off screen. */
  active?: boolean;
  /** The home header has slid away, so the phone pill rises to the top. */
  headerHidden?: boolean;
  /** The header holds the Rev row, which makes it taller on a phone. */
  revs?: boolean;
}) {
  const visible = names.length > 0;
  const pillRef = useRef<HTMLButtonElement>(null);
  // The faces stay on the pill while it slips away.
  const lastNames = useRef(names);
  if (visible) lastNames.current = names;

  const [pill, setPill] = useState<{
    phase: PillPhase;
    key: number;
    /** Where the header was when the pill began to leave. */
    headerHidden: boolean;
  }>({
    phase: visible && active ? 'shown' : 'gone',
    key: 0,
    headerHidden,
  });
  // Seen posts slip away; leaving Home takes the pill at once, with the page.
  const phase: PillPhase =
    visible && active
      ? 'shown'
      : !active || pill.phase === 'gone'
        ? 'gone'
        : 'leaving';
  if (phase !== pill.phase) {
    // A pill called back while it slips away is a new one that slides in.
    setPill({
      phase,
      key: pill.phase === 'leaving' ? pill.key + 1 : pill.key,
      headerHidden,
    });
  }
  // A leaving pill stays put. Tapping it scrolls to the top, which brings
  // the header back, and the pill would ride down with it as it fades.
  const raised = phase === 'leaving' ? pill.headerHidden : headerHidden;

  useEffect(() => {
    if (pill.phase !== 'leaving') return;
    const { key } = pill;
    void playMotion(pillRef.current, SLIDE_OUT, {
      duration: 200,
      easing: REV_EASE_IN,
      // Stay faded until React takes it away.
      commit: true,
    })
      .catch(() => false)
      .then(() =>
        setPill((current) =>
          current.phase === 'leaving' && current.key === key
            ? { ...current, phase: 'gone', key: key + 1 }
            : current
        )
      );
  }, [pill]);

  const floating =
    typeof document === 'undefined' || phase === 'gone'
      ? null
      : createPortal(
          <FloatingNotice
            key={pill.key}
            ref={pillRef}
            className="new-posts-float"
            data-testid="new-posts-float"
            data-header-hidden={raised ? '' : undefined}
            data-revs={revs ? '' : undefined}
            data-leaving={phase === 'leaving' ? '' : undefined}
            aria-label="View new posts"
            onClick={onClick}
          >
            <ArrowUpwardIcon sx={{ fontSize: 18 }} />
            <Faces names={lastNames.current} />
            posted
          </FloatingNotice>,
          document.body
        );

  return (
    <>
      {visible ? (
        <Notice
          data-testid="new-posts-notice"
          aria-label="New posts"
          onClick={onClick}
        >
          <FullChip className="new-posts-full" data-testid="new-posts-full">
            <Faces names={names} />
            <ArrowUpwardIcon sx={{ fontSize: 16 }} />
            <Typography
              variant="body2"
              fontWeight={700}
              sx={{ fontSize: 13, color: 'inherit' }}
            >
              New posts
            </Typography>
          </FullChip>
        </Notice>
      ) : null}
      {floating}
    </>
  );
}
